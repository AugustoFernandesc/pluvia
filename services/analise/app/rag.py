"""Consulta à base de conhecimento: recuperação + geração, com cache e fallback.

Fluxo de uma pergunta:
1. Cache: a mesma pergunta respondida há pouco volta sem chamar o modelo (CACHE).
2. Recuperação: busca semântica no pgvector; se o modelo de embeddings cair, busca
   por palavras-chave no PostgreSQL.
3. Geração: chain do LangChain (prompt | modelo com tools). O modelo decide se
   precisa de dados ao vivo (previsão de chuva, situação das regiões); se pedir,
   as tools consultam o Monitoramento, o Território e o Risco, e o modelo responde
   com os trechos e os dados. Tudo protegido por timeout, retry e circuit breaker.
4. Fallback: se a geração falhar, devolve os trechos recuperados com um texto
   montado sem o modelo (FALLBACK). Sem trechos, não há o que devolver: 503.
"""

import hashlib
import json
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from cachetools import TTLCache
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.tools import BaseTool

from app.base_conhecimento import RecuperadorPluvia, Trecho
from app.llm import ClienteLLM, LLMIndisponivel

INSTRUCOES = (
    "Você é o assistente técnico do Pluvia, sistema de prevenção de alagamentos "
    "de Lavras/MG usado pela equipe da prefeitura. Responda em português do Brasil, "
    "de forma objetiva, em no máximo 5 frases."
)

PROMPT_COM_RECUPERACAO = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            INSTRUCOES
            + " Use SOMENTE as informações do contexto e os dados que as ferramentas "
            "devolverem. Para perguntas sobre chuva, previsão do tempo ou a situação "
            "atual das regiões, chame a ferramenta adequada antes de responder; não "
            "invente números. Não afirme ações, ocorrências ou fatos que não estejam no "
            "contexto ou nos dados. Se nem o contexto nem as ferramentas tiverem a resposta, "
            "diga que não há informação disponível. Termine indicando entre colchetes "
            "os títulos dos documentos ou as ferramentas usadas.",
        ),
        ("human", "Hoje é {hoje}.\n\nContexto:\n{contexto}\n\nPergunta: {pergunta}"),
    ]
)

PROMPT_SEM_RECUPERACAO = ChatPromptTemplate.from_messages(
    [("system", INSTRUCOES), ("human", "{pergunta}")]
)


FUSO_LAVRAS = ZoneInfo("America/Sao_Paulo")
DIAS_DA_SEMANA = (
    "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo",
)


def hoje_em_lavras(agora: datetime | None = None) -> str:
    data = (agora or datetime.now(FUSO_LAVRAS)).astimezone(FUSO_LAVRAS).date()
    return f"{DIAS_DA_SEMANA[data.weekday()]}, {data.isoformat()}"


def chamada_escrita_como_texto(conteudo: Any, nomes: set[str]) -> dict[str, Any] | None:
    """Modelos pequenos às vezes escrevem o pedido de tool como JSON no texto, em vez
    de usar o campo tool_calls. Reconhece esse formato para a tool ser executada."""
    if not isinstance(conteudo, str) or not conteudo.strip().startswith("{"):
        return None
    try:
        dados = json.loads(conteudo)
    except ValueError:
        return None
    if isinstance(dados, dict) and dados.get("name") in nomes:
        return {"name": dados["name"], "args": {}, "id": "chamada-em-texto", "type": "tool_call"}
    return None


class SemResposta(Exception):
    """O modelo está fora e não há trechos para montar uma resposta de fallback."""


@dataclass
class Resposta:
    resposta: str
    trechos: list[Trecho]
    origem: str
    modelo: str | None
    latencia_ms: int = 0
    busca_degradada: bool = False
    etapas_ms: dict[str, int] = field(default_factory=dict)
    ferramentas: list[str] = field(default_factory=list)

    def json(self) -> dict[str, Any]:
        return {
            "resposta": self.resposta,
            "trechos": [t.json() for t in self.trechos],
            "origem": self.origem,
            "modelo": self.modelo,
            "latenciaMs": self.latencia_ms,
            "buscaDegradada": self.busca_degradada,
            "etapasMs": self.etapas_ms,
            "ferramentas": self.ferramentas,
        }


def formatar_contexto(trechos: list[Trecho]) -> str:
    return "\n\n".join(f"[{t.titulo}]\n{t.conteudo}" for t in trechos)


def resposta_de_fallback(trechos: list[Trecho]) -> str:
    itens = "\n".join(f"- [{t.titulo}] {t.conteudo[:300].strip()}" for t in trechos)
    return (
        "O modelo de linguagem está indisponível no momento. "
        "Estes são os trechos da base de conhecimento mais relacionados à pergunta:\n"
        + itens
    )


class ServicoConsultas:
    def __init__(
        self,
        llm: ClienteLLM,
        recuperador: RecuperadorPluvia,
        cache_ttl_s: int,
        cache_tamanho: int,
        ferramentas: Sequence[BaseTool] = (),
    ) -> None:
        self._llm = llm
        self._recuperador = recuperador
        self._cache: TTLCache[str, Resposta] = TTLCache(maxsize=cache_tamanho, ttl=cache_ttl_s)
        self._ferramentas = {f.name: f for f in ferramentas}
        parser = StrOutputParser()
        modelo = llm.chat_com_ferramentas(ferramentas) if ferramentas else llm.chat()
        self._chain_rag = PROMPT_COM_RECUPERACAO | modelo
        self._responder = llm.chat() | parser
        self._chain_sem_ferramentas = PROMPT_COM_RECUPERACAO | llm.chat() | parser
        self._chain_direta = PROMPT_SEM_RECUPERACAO | llm.chat() | parser

    @property
    def itens_em_cache(self) -> int:
        return len(self._cache)

    async def consultar(
        self, pergunta: str, usar_recuperacao: bool = True, usar_cache: bool = True
    ) -> Resposta:
        inicio = time.perf_counter()
        chave = self._chave(pergunta, usar_recuperacao)

        if usar_cache and (guardada := self._cache.get(chave)):
            return Resposta(
                guardada.resposta,
                guardada.trechos,
                "CACHE",
                guardada.modelo,
                _ms(inicio),
                guardada.busca_degradada,
            )

        etapas: dict[str, int] = {}
        trechos: list[Trecho] = []
        degradada = False
        if usar_recuperacao:
            marco = time.perf_counter()
            trechos, degradada = await self._recuperador.buscar_com_degradacao(pergunta)
            etapas["recuperacao"] = _ms(marco)

        marco = time.perf_counter()
        usadas: list[str] = []
        try:
            if usar_recuperacao:
                texto = await self._gerar_com_ferramentas(trechos, pergunta, usadas)
            else:
                texto = await self._llm.executar(self._chain_direta, {"pergunta": pergunta})
        except LLMIndisponivel as erro:
            if not trechos:
                raise SemResposta(str(erro)) from erro
            return Resposta(
                resposta_de_fallback(trechos), trechos, "FALLBACK", None, _ms(inicio), degradada
            )
        etapas["geracao"] = _ms(marco)

        resposta = Resposta(
            texto.strip(), trechos, "LLM", self._llm.modelo, _ms(inicio), degradada, etapas, usadas
        )
        # Respostas com dados ao vivo envelhecem com os dados; só as da base vão ao cache.
        if not degradada and not usadas:
            self._cache[chave] = resposta
        return resposta

    async def _gerar_com_ferramentas(
        self, trechos: list[Trecho], pergunta: str, usadas: list[str]
    ) -> str:
        entrada = {"contexto": formatar_contexto(trechos), "pergunta": pergunta, "hoje": hoje_em_lavras()}
        pedido: AIMessage = await self._llm.executar(self._chain_rag, entrada)
        if not pedido.tool_calls:
            chamada = chamada_escrita_como_texto(pedido.content, set(self._ferramentas))
            if chamada is None and str(pedido.content).strip().startswith("{"):
                # JSON que não é pedido de tool: o modelo se confundiu com as tools ligadas.
                return await self._llm.executar(self._chain_sem_ferramentas, entrada)
            if chamada is None:
                return str(pedido.content)
            pedido = AIMessage(content="", tool_calls=[chamada])
        mensagens: list[BaseMessage] = [*PROMPT_COM_RECUPERACAO.format_messages(**entrada), pedido]
        for chamada in pedido.tool_calls:
            ferramenta = self._ferramentas.get(chamada["name"])
            if ferramenta is None:
                conteudo = '{"erro": "ferramenta desconhecida"}'
            else:
                conteudo = await ferramenta.ainvoke({})
                usadas.append(chamada["name"])
            mensagens.append(ToolMessage(content=conteudo, tool_call_id=chamada["id"]))
        # Modelos pequenos tendem a só resumir o resultado da tool; a pergunta volta ao fim.
        mensagens.append(
            HumanMessage(
                content=f"Responda agora à pergunta: {pergunta}\n"
                "Use os dados das ferramentas só se forem relevantes para ela; "
                "caso contrário, responda com o contexto."
            )
        )
        return await self._llm.executar(self._responder, mensagens)

    def _chave(self, pergunta: str, usar_recuperacao: bool) -> str:
        normalizada = " ".join(pergunta.lower().split())
        bruto = f"{self._llm.modelo}|{usar_recuperacao}|{normalizada}"
        return hashlib.sha256(bruto.encode("utf-8")).hexdigest()


def _ms(inicio: float) -> int:
    return round((time.perf_counter() - inicio) * 1000)
