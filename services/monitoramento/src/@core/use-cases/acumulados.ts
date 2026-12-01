import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

import { criarEnvelope, PUBLICADOR_EVENTOS, PublicadorEventos } from '@domain/evento';
import {
  Acumulado,
  JANELA_72H,
  PedidoSimulacao,
  REPOSITORIO_LEITURAS,
  RepositorioLeituras,
} from '@domain/leitura-chuva';

export const ROTA_ACUMULADO_ATUALIZADO = 'monitoramento.acumulado.atualizado';
const TIPO_ACUMULADO_ATUALIZADO = 'AcumuladoAtualizado';

function eventoDoAcumulado(acumulado: Acumulado, agora: Date, correlationId?: string) {
  return {
    routingKey: ROTA_ACUMULADO_ATUALIZADO,
    envelope: criarEnvelope(TIPO_ACUMULADO_ATUALIZADO, acumulado, agora, correlationId),
  };
}

/**
 * Grava a chuva simulada, soma as últimas 72 horas da região e publica o
 * acumulado. Sem outbox (05-dados.md): se a publicação falhar, a leitura já
 * está gravada e o RepublicarAcumulados manda o valor atual no minuto seguinte.
 */
@Injectable()
export class SimularChuva {
  private readonly logger = new Logger(SimularChuva.name);

  constructor(
    @Inject(REPOSITORIO_LEITURAS) private readonly leituras: RepositorioLeituras,
    @Inject(PUBLICADOR_EVENTOS) private readonly publicador: PublicadorEventos,
  ) {}

  async executar(pedido: PedidoSimulacao, correlationId?: string): Promise<Acumulado> {
    const agora = new Date();
    const valorMm = await this.leituras.gravarESomar({
      id: randomUUID(),
      regiaoId: pedido.regiaoId,
      valorMm: pedido.valorMm,
      origem: 'SIMULADA',
      medidaEm: agora,
    });
    const acumulado: Acumulado = {
      regiaoId: pedido.regiaoId,
      janela: JANELA_72H,
      valorMm,
      calculadoEm: agora.toISOString(),
    };
    try {
      await this.publicador.publicar([eventoDoAcumulado(acumulado, agora, correlationId)]);
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      this.logger.warn(`Acumulado gravado sem publicar; sai na próxima republicação: ${mensagem}`);
    }
    return acumulado;
  }
}

/** Publica o acumulado atual de toda região com leitura nas últimas 72 horas. */
@Injectable()
export class RepublicarAcumulados {
  constructor(
    @Inject(REPOSITORIO_LEITURAS) private readonly leituras: RepositorioLeituras,
    @Inject(PUBLICADOR_EVENTOS) private readonly publicador: PublicadorEventos,
  ) {}

  /** Devolve quantos eventos publicou. */
  async executar(): Promise<number> {
    const agora = new Date();
    const somas = await this.leituras.somarPorRegiao(agora);
    if (somas.length === 0) return 0;
    const eventos = somas.map((s) =>
      eventoDoAcumulado(
        { regiaoId: s.regiaoId, janela: JANELA_72H, valorMm: s.valorMm, calculadoEm: agora.toISOString() },
        agora,
      ),
    );
    await this.publicador.publicar(eventos);
    return eventos.length;
  }
}
