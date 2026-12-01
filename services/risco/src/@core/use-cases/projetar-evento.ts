import { Inject, Injectable, Logger } from '@nestjs/common';

import { Envelope } from '@domain/evento';
import {
  EstadoPanorama,
  REPOSITORIO_PANORAMAS,
  RepositorioPanoramas,
  ResultadoDaProjecao,
  aplicarEmissao,
  aplicarReconhecimento,
} from '@domain/panorama';
import { NIVEIS_POR_GRAVIDADE, NivelAtencao } from '@domain/sinalizacao';

/** Mensagem que nunca vai poder ser processada. Não adianta tentar de novo. */
export class EventoInvalido extends Error {}

export type ResultadoDoProjetor = ResultadoDaProjecao | 'ignorado';

/**
 * Aplica um evento recebido do RabbitMQ no modelo de leitura. O projetor trata
 * SinalizacaoEmitida e SinalizacaoReconhecida. Os outros eventos da fila
 * risco.projetor são reconhecidos e ignorados.
 */
@Injectable()
export class ProjetarEvento {
  private readonly logger = new Logger(ProjetarEvento.name);

  constructor(
    @Inject(REPOSITORIO_PANORAMAS) private readonly panoramas: RepositorioPanoramas,
  ) {}

  async executar(envelope: Envelope): Promise<ResultadoDoProjetor> {
    switch (envelope.tipo) {
      case 'SinalizacaoEmitida':
        return this.sinalizacaoEmitida(envelope);
      case 'SinalizacaoReconhecida':
        return this.sinalizacaoReconhecida(envelope);
      default:
        return 'ignorado';
    }
  }

  private async sinalizacaoEmitida(envelope: Envelope): Promise<ResultadoDoProjetor> {
    const { sinalizacaoId, regiaoId, nivelAtencao } = envelope.dados as {
      sinalizacaoId?: unknown;
      regiaoId?: unknown;
      nivelAtencao?: unknown;
    };
    if (
      typeof sinalizacaoId !== 'string' ||
      typeof regiaoId !== 'string' ||
      !NIVEIS_POR_GRAVIDADE.includes(nivelAtencao as NivelAtencao)
    ) {
      throw new EventoInvalido('SinalizacaoEmitida sem sinalizacaoId, regiaoId ou nivelAtencao válido.');
    }
    return this.aplicar(envelope, regiaoId, `sinalização ${sinalizacaoId} ABERTA (${nivelAtencao})`, (atual) =>
      aplicarEmissao(atual, sinalizacaoId, nivelAtencao as NivelAtencao),
    );
  }

  private async sinalizacaoReconhecida(envelope: Envelope): Promise<ResultadoDoProjetor> {
    const { sinalizacaoId, regiaoId } = envelope.dados as { sinalizacaoId?: unknown; regiaoId?: unknown };
    if (typeof sinalizacaoId !== 'string' || typeof regiaoId !== 'string') {
      throw new EventoInvalido('SinalizacaoReconhecida sem sinalizacaoId ou regiaoId.');
    }
    return this.aplicar(envelope, regiaoId, `sinalização ${sinalizacaoId} RECONHECIDA`, (atual) => ({
      ...atual,
      documento: aplicarReconhecimento(atual.documento, sinalizacaoId, envelope.ocorridoEm),
    }));
  }

  private async aplicar(
    envelope: Envelope,
    regiaoId: string,
    descricao: string,
    mudanca: (atual: EstadoPanorama) => EstadoPanorama,
  ): Promise<ResultadoDoProjetor> {
    const { resultado, versao } = await this.panoramas.projetar(envelope, regiaoId, mudanca);

    if (resultado === 'aplicado') {
      // Defasagem: do fato (ocorridoEm) até o modelo de leitura refletir.
      const defasagemMs = Date.now() - Date.parse(envelope.ocorridoEm);
      this.logger.log(`Panorama ${regiaoId} na versão ${versao}: ${descricao} (defasagem ${defasagemMs} ms).`);
    } else if (resultado === 'repetido') {
      this.logger.log(`Evento ${envelope.id} já processado, ignorado.`);
    } else {
      this.logger.warn(`Sem panorama para a região ${regiaoId}, evento ${envelope.id} descartado.`);
    }
    return resultado;
  }
}
