import { randomUUID } from 'crypto';

import { NIVEIS_POR_GRAVIDADE, NivelAtencao, Sinalizacao } from './sinalizacao';

/**
 * Limiares fixos sobre o acumulado de 72 horas, iguais para todas as regiões
 * (docs/parte4/contrato-simulacao-chuva.md). Do mais grave para o mais leve.
 */
const LIMIARES_72H: readonly { minimoMm: number; nivel: NivelAtencao }[] = [
  { minimoMm: 90, nivel: 'ALTA_ATENCAO' },
  { minimoMm: 60, nivel: 'ATENCAO' },
  { minimoMm: 30, nivel: 'OBSERVACAO' },
];

export function nivelPorAcumulado72h(valorMm: number): NivelAtencao {
  return LIMIARES_72H.find((l) => valorMm >= l.minimoMm)?.nivel ?? 'NORMAL';
}

function gravidade(nivel: NivelAtencao): number {
  // NIVEIS_POR_GRAVIDADE começa pelo mais grave: índice menor, mais grave.
  return NIVEIS_POR_GRAVIDADE.length - NIVEIS_POR_GRAVIDADE.indexOf(nivel);
}

export function maisGrave(a: NivelAtencao, b: NivelAtencao): NivelAtencao {
  return gravidade(b) > gravidade(a) ? b : a;
}

const MM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export interface AcumuladoParaAvaliar {
  regiaoId: string;
  valorMm: number;
  nivelAtual: NivelAtencao;
  agora: Date;
}

/**
 * Regra do avaliador: só emite quando o nível do acumulado é mais grave que o
 * nível atual da região. Igual ou mais brando não muda nada, então a
 * simulação só sobe o nível.
 */
export function avaliarAcumulado(a: AcumuladoParaAvaliar): Sinalizacao | null {
  const nivel = nivelPorAcumulado72h(a.valorMm);
  if (gravidade(nivel) <= gravidade(a.nivelAtual)) return null;
  const valor = MM.format(a.valorMm);
  return {
    id: randomUUID(),
    regiaoId: a.regiaoId,
    origem: 'OBSERVADO',
    nivelAtencao: nivel,
    motivo: `Acumulado de ${valor} mm em 72 horas`,
    fatores: [
      { tipo: 'ACUMULADO_CHUVA', descricao: `${valor} mm nas últimas 72 horas`, fonte: 'monitoramento' },
    ],
    estado: 'ABERTA',
    emitidaEm: a.agora,
    reconhecidaPor: null,
    reconhecidaEm: null,
    encerradaEm: null,
  };
}
