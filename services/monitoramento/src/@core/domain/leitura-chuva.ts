/** Única janela de acumulado desta versão: as últimas 72 horas. */
export const JANELA_72H = 'H72';
export const VALOR_MAXIMO_MM = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PedidoInvalido extends Error {}

export interface PedidoSimulacao {
  regiaoId: string;
  valorMm: number;
}

export interface LeituraChuva {
  id: string;
  regiaoId: string;
  valorMm: number;
  origem: 'SIMULADA';
  medidaEm: Date;
}

/** Corpo da resposta da simulação e `dados` do evento AcumuladoAtualizado. */
export interface Acumulado extends Record<string, unknown> {
  regiaoId: string;
  janela: typeof JANELA_72H;
  valorMm: number;
  calculadoEm: string;
}

export interface SomaPorRegiao {
  regiaoId: string;
  valorMm: number;
}

export const REPOSITORIO_LEITURAS = Symbol('RepositorioLeituras');

export interface RepositorioLeituras {
  /** Grava a leitura e devolve a soma da região nas 72 horas até `medidaEm`. */
  gravarESomar(leitura: LeituraChuva): Promise<number>;
  /** Soma da região nas 72 horas até `ate`; 0 sem leituras. */
  somarRegiao(regiaoId: string, ate: Date): Promise<number>;
  /** Soma das 72 horas até `ate` de cada região com leitura nessa janela. */
  somarPorRegiao(ate: Date): Promise<SomaPorRegiao[]>;
}

export function validarSimulacao(corpo: unknown): PedidoSimulacao {
  if (typeof corpo !== 'object' || corpo === null) {
    throw new PedidoInvalido('O corpo deve ser um objeto com regiaoId e valorMm.');
  }
  const { regiaoId, valorMm } = corpo as Record<string, unknown>;
  if (typeof regiaoId !== 'string' || !UUID.test(regiaoId)) {
    throw new PedidoInvalido('regiaoId deve ser um uuid.');
  }
  if (
    typeof valorMm !== 'number' ||
    !Number.isFinite(valorMm) ||
    valorMm <= 0 ||
    valorMm > VALOR_MAXIMO_MM
  ) {
    throw new PedidoInvalido(`valorMm deve ser um número maior que 0 e até ${VALOR_MAXIMO_MM}.`);
  }
  return { regiaoId, valorMm };
}
