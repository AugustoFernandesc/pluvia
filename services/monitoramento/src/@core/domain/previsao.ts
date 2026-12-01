export interface PrevisaoDia {
  data: string;
  chuvaMm: number;
  probabilidadePct: number | null;
}

export interface PrevisaoDoProvedor {
  municipio: string;
  fonte: string;
  dias: PrevisaoDia[];
}

export interface Previsao extends PrevisaoDoProvedor {
  consultadaEm: string;
}

export class PrevisaoIndisponivel extends Error {}

export const PROVEDOR_PREVISAO = Symbol('ProvedorPrevisao');

export interface ProvedorPrevisao {
  /** Chuva diária prevista a partir de hoje. Lança PrevisaoIndisponivel em qualquer falha. */
  consultar(dias: number): Promise<PrevisaoDoProvedor>;
}
