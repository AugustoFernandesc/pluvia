# RAG, LangChain e LLM como serviço distribuído

Serviço: [`services/analise`](../../services/analise). Medições atualizadas em 29/11/2026, num notebook com GPU NVIDIA RTX 4050 (6 GB), com o Ollama em container usando a GPU (`docker-compose.gpu.yml`). As medições de 25/11, só com CPU, ficam na seção de latência para comparação.

| Item | Escolha | Onde |
|---|---|---|
| Modelo de geração | `qwen2.5:3b` no Ollama (local, sem retenção de dados) | `services/analise/llm.env` |
| Modelo de embeddings | `bge-m3` (1024 dimensões, multilíngue) | `services/analise/llm.env` |
| Base vetorial | PostgreSQL com pgvector, índice HNSW por cosseno | `app/base_conhecimento.py` |
| Base de conhecimento | 8 documentos do domínio, em 36 trechos: regras do Pluvia, dados do IBGE, clima de Lavras e orientações da Defesa Civil | `services/analise/conhecimento/` |
| Tools do assistente | `consultar_previsao_chuva` (Monitoramento → Open-Meteo) e `consultar_situacao_regioes` (Território, Risco e Monitoramento) | `app/analises.py` |

---

## Pipeline do RAG

```mermaid
flowchart LR
    D[Documentos .md] -->|RecursiveCharacterTextSplitter<br/>800 caracteres, 120 de sobreposição| T[Trechos]
    T -->|bge-m3| E[Embeddings]
    E --> V[(pgvector)]
    P[Pergunta] -->|bge-m3| Q[Embedding da pergunta]
    Q -->|3 trechos mais próximos| V
    V --> C["Chain LangChain:<br/>prompt | qwen2.5:3b | parser"]
    P --> C
    C --> R[Resposta com os títulos usados]
```

1. **Ingestão:** na subida, o serviço indexa a pasta `conhecimento/`. Um documento já indexado com o mesmo conteúdo (hash SHA-256) é ignorado. `POST /v1/documentos` indexa um texto a partir de uma URL.
2. **Embeddings:** feitos pelo `OllamaEmbeddings` do LangChain.
3. **Armazenamento:** a tabela `trechos` tem a coluna `embedding vector(1024)` e o índice HNSW.
4. **Recuperação:** a classe `RecuperadorPluvia` é um `BaseRetriever` do LangChain e devolve os 3 trechos mais próximos (`RAG_TRECHOS`) pela distância de cosseno.
5. **Geração com tools:** a chain `PROMPT_COM_RECUPERACAO | modelo.bind_tools(...)` recebe a pergunta, a data de hoje e os trechos. O modelo decide se precisa de dados ao vivo:
   - **Sem tool:** responde só com os trechos (perguntas sobre regras, Lavras, orientações).
   - **Com tool:** as tools consultam o sistema por HTTP e o modelo responde com os trechos e os dados. "Vai chover hoje?" chama `consultar_previsao_chuva`; "onde choveu mais?" chama `consultar_situacao_regioes`.

   O prompt proíbe inventar números ou fatos fora do contexto e dos dados. Respostas que usaram tools não entram no cache, porque os dados mudam.

### Por que o assistente precisa de tools

A base de conhecimento é estática. Perguntas como "vai chover hoje?" ou "como está a Zona Oeste agora?" dependem de dados que mudam a cada minuto, e nenhum documento responde isso. Antes das tools, o assistente dizia que a base não cobria o assunto. Agora a previsão vem do Open-Meteo, via Monitoramento, e a situação de cada região vem do Território, do Risco e do Monitoramento.

---

## Avaliação: com e sem recuperação

São 9 perguntas: 7 sobre o domínio, 1 que depende de dado ao vivo (previsão) e 1 fora do escopo, para testar se o modelo recusa. Cada uma foi feita duas vezes, sem cache: uma só com o modelo e outra com o RAG e as tools. O critério objetivo é a quantidade de fatos esperados que aparecem na resposta. As respostas completas estão em [`avaliacao-rag-bruta.md`](avaliacao-rag-bruta.md).

Para reproduzir: `docker compose exec analise python -m app.avaliacao`

| # | Pergunta | Sem recuperação | Com recuperação |
|---|---|---|---|
| 1 | A partir de quantos mm uma região entra em ATENCAO | ❌ 0/2. **Inventou** "50 mm em 24 horas" | ✅ 2/2. "60 mm nas últimas 72 horas" |
| 2 | O que fazer em ALTA_ATENCAO | ❌ 0/2. Genérico | ✅ 2/2. Prontidão e aviso à Defesa Civil |
| 3 | Por que não cancelar uma ação PENDENTE | ⚠️ 1/2 | ✅ 2/2. Equipe e veículo já reservados |
| 4 | Ocorrências e afetados em Lavras (1991 a 2025) | ❌ 0/2. Disse que não sabe | ⚠️ 1/2. Acertou os 3.077 afetados, errou o número de ocorrências |
| 5 | Cuidados na limpeza depois do alagamento | ⚠️ 1/2 | ✅ 2/2. Luvas e botas |
| 6 | População de Lavras no Censo 2022 | ❌ 0/1. **Disse que o censo não foi feito** | ✅ 1/1. 104.761 habitantes |
| 7 | Telefone da Defesa Civil | ✅ 1/1 | ✅ 1/1. 199 |
| 8 | Vai chover hoje em Lavras? (dado ao vivo) | ❌ 0/2. "Não tenho acesso a dados em tempo real" | ✅ 2/2. Chamou a tool de previsão: 13,2 mm |
| 9 | Plantio de café (fora do escopo) | ❌ Respondeu com segurança fora do domínio | ✅ "Não há informação disponível" |
| | **Total de fatos** | **3/15 (20%)** | **14/15 (93%)** |

| Modo | Latência mediana | Latência máxima |
|---|---|---|
| Sem recuperação | 2,0 s | 3,3 s |
| Com recuperação e tools | 2,7 s | 6,8 s |

**Análise:**
- **Sem recuperação, o modelo alucina com confiança.** Inventou a regra do nível ATENCAO e afirmou que o Censo 2022 não foi realizado. Num sistema de prevenção, isso é pior do que não responder.
- **Com recuperação, as respostas seguem a base.** A regra de 60 mm, a população do IBGE e as orientações da Defesa Civil vieram dos documentos certos.
- **As tools resolvem o que a base não tem.** A pergunta 8 só tem resposta com dado ao vivo: sem tools o modelo recusa; com elas, responde a previsão real do dia.
- **Limite do modelo de 3B:** ele às vezes chama uma tool desnecessária (perguntas 1, 4, 6 e 7). Depois da tool, o prompt repete a pergunta e manda usar os dados só se forem relevantes, e por isso essas respostas continuam certas. O erro da pergunta 4 é de leitura do trecho pelo modelo, não de recuperação: o trecho certo veio em primeiro lugar.

---

## LLM como dependência remota falível

O enunciado pede pelo menos 2 mecanismos. **Os 4 estão implementados** e foram testados com o Ollama parado de verdade (`docker compose stop ollama`):

| Mecanismo | Implementação | Evidência medida |
|---|---|---|
| **Timeout** | 60 s por tentativa (`LLM_TIMEOUT_S`) | Nenhuma chamada fica pendurada |
| **Retry com backoff** | `with_retry` do LangChain, até 3 tentativas com backoff exponencial e jitter, só para falha de rede | A primeira consulta com o Ollama fora levou cerca de 20 s, contando as tentativas |
| **Circuit breaker** | Abre depois de 3 falhas seguidas, espera 30 s e testa de novo (`app/resiliencia.py`) | Com o circuito aberto, a consulta respondeu em **4 ms**, em vez de 20 s. Depois que o Ollama voltou: MEIO_ABERTO → uma chamada de teste → FECHADO |
| **Cache** | Por chave (modelo, modo e pergunta normalizada), TTL de 10 min, 256 entradas | A mesma pergunta respondeu em **0 ms** com `origem: CACHE`, contra 17 s gerando |
| **Fallback** | Sem o modelo, a resposta traz os trechos mais relevantes com `origem: FALLBACK`. Se o modelo de embeddings também cair, a busca passa a ser por palavras-chave no PostgreSQL (`buscaDegradada: true`) | Com o Ollama parado, 4 de 4 perguntas responderam com os trechos certos |

**Síntese da região:** também fica em cache, com chave pelos dados atuais de Território e Risco. Se o risco mudar, a chave muda e a síntese é refeita. Respostas de fallback não entram no cache.

`GET /v1/llm` mostra o estado do circuito e quantas respostas há em cache, para acompanhar ao vivo na apresentação.

**Quando não há o que devolver:** com o modelo fora e nenhum trecho encontrado, a resposta é **503** em `problem+json`. O serviço não inventa resposta.

---

## Latência

### Com GPU (configuração atual)

Com o Ollama na RTX 4050 (`docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d`), o `qwen2.5:3b` roda 100% na GPU, e a mesma pergunta curta caiu de **23 s na CPU para 3,8 s**. Na avaliação acima, a mediana com RAG e tools ficou em **2,7 s**. Máquinas sem GPU NVIDIA usam o `docker-compose.yml` normal e caem nos tempos de CPU abaixo.

### Só com CPU (medição de 25/11)

Medida em 5 consultas novas e nas 12 chamadas da avaliação, sem cache.

| Etapa | Mediana | Observação |
|---|---|---|
| Recuperação (embedding da pergunta + busca no pgvector) | **67 ms** | A busca vetorial é desprezível |
| Geração com RAG | **16,9 s** | Domina o tempo total |
| Geração sem RAG | 5,8 s | O prompt é menor |
| Resposta do cache | **0 ms** | — |
| Fallback com o circuito aberto | **4 ms** | — |

**De onde vem o tempo** (uma chamada típica, medida no próprio Ollama):

| | Tokens | Tempo | Vazão |
|---|---|---|---|
| Entrada (prompt + 4 trechos) | 823 | 11,9 s | ~69 tokens/s |
| Saída (resposta) | 122 | 8,3 s | ~14,7 tokens/s |

O gargalo é **ler o contexto na CPU**: os 4 trechos quase triplicam a entrada. Para reduzir:
- **GPU:** reduz o tempo em uma ordem de grandeza.
- **Menos trechos ou trechos menores:** com `RAG_TRECHOS=2`, a entrada cai pela metade, mas o risco de perder o trecho certo aumenta.
- **Cache:** perguntas repetidas, frequentes num painel, custam zero.

**Aplicado:** `RAG_TRECHOS` caiu de 4 para 3, com a mesma qualidade na avaliação (10/11 fatos). O Ollama mantém o modelo carregado (`OLLAMA_KEEP_ALIVE=-1`), e a Análise, ao subir, aquece o modelo e gera a síntese das 5 regiões. Com o sistema inteiro rodando no notebook, a geração com RAG ficou entre 18 e 34 s, contra 17 s com a Análise sozinha: o gargalo é a CPU dividida com os outros containers.

### Memória

Sem ajuste, o Ollama reserva memória para um contexto muito maior do que o RAG usa. Com as configurações abaixo (`infra/ollama/compose.yaml`), a memória cai sem mudar as respostas: a avaliação repetida deu os mesmos **10/11 fatos**.

| Configuração | Efeito |
|---|---|
| Pesos em **Q4** (padrão do `qwen2.5:3b` no Ollama) | O modelo ocupa 2,1 GB em vez de ~6 GB em 16 bits |
| `OLLAMA_CONTEXT_LENGTH=4096` | Contexto de 4.096 tokens. O prompt do RAG usa ~900 |
| `OLLAMA_KV_CACHE_TYPE=q8_0` com `OLLAMA_FLASH_ATTENTION=1` | Cache de contexto quantizado em 8 bits: metade da memória do cache |
| `OLLAMA_MAX_LOADED_MODELS=2` | Os dois modelos ficam carregados juntos |

| Medição | Antes | Depois |
|---|---|---|
| Pico de memória do container do Ollama (`docker stats`, inclui cache de arquivos do sistema) | 6,8 GB | **3,7 GB** |
| Modelos carregados (`ollama ps`) | — | `qwen2.5:3b` 2,1 GB + `bge-m3` 1,2 GB |

**Teste descartado:** carregar um modelo por vez (`OLLAMA_MAX_LOADED_MODELS=1`) quase não economizou memória e acrescentou ~1,5 s a cada pergunta, porque o Ollama descarrega um modelo e carrega o outro entre a busca e a geração.

**Máquina da apresentação:** o sistema inteiro usa ~3,5 GB e o Ollama ~3,7 GB. Num notebook de 16 GB, o Docker no Windows só pode usar metade da RAM por padrão. Para liberar 10 GB, crie `C:\Users\<usuario>\.wslconfig` com:

```
[wsl2]
memory=10GB
```

---

## Custo por operação

**Uma consulta com RAG ≈ 950 tokens:** cerca de 830 de entrada e 120 de saída, mais 1 embedding da pergunta.

### Local (configuração atual)
- **Custo por token: zero.** O custo é de infraestrutura: a máquina e a energia.
- **Capacidade de uma instância:** cerca de 17 s por consulta, processadas uma de cada vez, o que dá **~5.000 consultas por dia** com 24 h de uso contínuo.
- **Escala:** uma réplica a mais de Ollama soma a mesma capacidade. O cache reduz a carga real, porque o painel repete as mesmas perguntas.
- **Privacidade:** nenhum dado sai da infraestrutura do município, o que é coerente com a LGPD.

### Comparação com um provedor de API pago

```
custo por consulta = 830 × (preço por token de entrada) + 120 × (preço por token de saída)
custo por mês      = custo por consulta × consultas por dia × 30 × (1 − taxa de acerto do cache)
```

| Cenário | Consultas/dia | Tokens/mês, sem cache | Com 40% de cache |
|---|---|---|---|
| Piloto (1 município) | 200 | 5,7 milhões | 3,4 milhões |
| 10 municípios | 2.000 | 57 milhões | 34 milhões |

Os preços por token mudam com frequência e variam por provedor. Por isso o cálculo usa a fórmula, e o preço deve ser consultado na tabela oficial do provedor no dia da comparação. Com um provedor pago, os dados saem da infraestrutura, então é preciso escolher um que não retenha os dados enviados.

---

## Como demonstrar ao vivo (cerca de 3 minutos)

```bash
# 1. RAG: pergunta do domínio, com a resposta e os trechos usados
curl -X POST .../v1/consultas -d '{"pergunta":"Qual percentil faz uma região entrar em ATENCAO?"}'

# 2. Comparação: a mesma pergunta sem recuperação (o modelo inventa)
curl -X POST .../v1/consultas -d '{"pergunta":"...","usarRecuperacao":false}'

# 3. Cache: repetir a pergunta 1, que volta com "origem":"CACHE" em ~0 ms

# 4. Falha: derrubar o modelo
docker compose stop ollama
curl -X POST .../v1/consultas -d '{"pergunta":"O que fazer em alta atenção?"}'  # FALLBACK
curl .../v1/llm   # "circuito":"ABERTO"

# 5. Recuperação
docker compose start ollama   # depois de 30 s: MEIO_ABERTO, depois FECHADO
```
