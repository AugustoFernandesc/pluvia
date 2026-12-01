/** Action as Operações returns it (only the fields the agent's view needs). */
export interface AcaoOperacoes {
  id: string;
  regiaoId: string;
  tipo: string;
  data: string;
  turno: string;
  estado: string;
  equipeId: string | null;
  resultado?: string | null;
  _links?: Record<string, { href: string; method?: string }>;
}

export interface AcaoResumida {
  id: string;
  titulo: string;
  quando: string;
  estado: string;
  resultado: string | null;
  _links: Record<string, { href: string; method?: string }>;
}

const TIPOS: Record<string, string> = {
  VISTORIA: 'Vistoria',
  LIMPEZA_DRENAGEM: 'Limpeza de drenagem',
  DESOBSTRUCAO: 'Desobstrução',
  INSPECAO_PONTO_CRITICO: 'Inspeção de ponto crítico',
};
const TURNOS: Record<string, string> = { MANHA: 'manhã', TARDE: 'tarde', NOITE: 'noite' };

/** Field transitions the agent may execute. `cancelar` is a management decision and never reaches the app. */
const LINKS_DO_AGENTE = ['iniciar', 'concluir'] as const;

/** Estados que o agente acompanha; PENDENTE e REJEITADA nunca chegam a uma equipe. */
export const ESTADOS_DO_AGENTE = ['CONFIRMADA', 'EM_EXECUCAO', 'CONCLUIDA', 'CANCELADA'];

export function resumirAcao(acao: AcaoOperacoes, nomeRegiao: string | null): AcaoResumida {
  const [, mes, dia] = acao.data.split('-');
  const self = `/mobile/v1/acoes/${acao.id}`;
  const links: AcaoResumida['_links'] = { self: { href: self } };
  for (const nome of LINKS_DO_AGENTE) {
    const link = acao._links?.[nome];
    if (link) links[nome] = { href: `${self}/${link.href.split('/').pop()}`, method: 'POST' };
  }
  const tipo = TIPOS[acao.tipo] ?? acao.tipo;
  return {
    id: acao.id,
    titulo: nomeRegiao ? `${tipo} · ${nomeRegiao}` : tipo,
    quando: `${dia}/${mes}, ${TURNOS[acao.turno] ?? acao.turno.toLowerCase()}`,
    estado: acao.estado,
    resultado: acao.resultado ?? null,
    _links: links,
  };
}

/** Datas do período pedido, no fuso de Lavras (UTC-3). */
export function periodo(nome: 'HOJE' | 'SEMANA', agora = new Date()): { dataDe: string; dataAte: string } {
  const hoje = new Date(agora.getTime() - 3 * 60 * 60 * 1000);
  const fim = new Date(hoje.getTime() + (nome === 'SEMANA' ? 6 : 0) * 24 * 60 * 60 * 1000);
  return { dataDe: hoje.toISOString().slice(0, 10), dataAte: fim.toISOString().slice(0, 10) };
}
