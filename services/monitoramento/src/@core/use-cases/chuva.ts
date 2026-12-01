import { Inject, Injectable } from '@nestjs/common';

import { Acumulado, JANELA_72H, REPOSITORIO_LEITURAS, RepositorioLeituras } from '@domain/leitura-chuva';
import { PROVEDOR_PREVISAO, Previsao, ProvedorPrevisao } from '@domain/previsao';

export const DIAS_PREVISAO = 3;
export const CACHE_PREVISAO_MS = Symbol('CachePrevisaoMs');

/** Chuva observada na região nas últimas 72 horas. */
@Injectable()
export class ConsultarChuvaObservada {
  constructor(@Inject(REPOSITORIO_LEITURAS) private readonly leituras: RepositorioLeituras) {}

  async executar(regiaoId: string): Promise<Acumulado> {
    const agora = new Date();
    return {
      regiaoId,
      janela: JANELA_72H,
      valorMm: await this.leituras.somarRegiao(regiaoId, agora),
      calculadoEm: agora.toISOString(),
    };
  }
}

/**
 * Previsão do município, guardada em memória para não chamar o provedor externo
 * a cada pergunta. Se o provedor falhar, a falha sobe como PrevisaoIndisponivel.
 */
@Injectable()
export class ConsultarPrevisao {
  private guardada?: { previsao: Previsao; expiraEm: number };

  constructor(
    @Inject(PROVEDOR_PREVISAO) private readonly provedor: ProvedorPrevisao,
    @Inject(CACHE_PREVISAO_MS) private readonly cacheMs: number,
  ) {}

  async executar(): Promise<Previsao> {
    const agora = Date.now();
    if (this.guardada && this.guardada.expiraEm > agora) return this.guardada.previsao;
    const previsao: Previsao = {
      ...(await this.provedor.consultar(DIAS_PREVISAO)),
      consultadaEm: new Date(agora).toISOString(),
    };
    this.guardada = { previsao, expiraEm: agora + this.cacheMs };
    return previsao;
  }
}
