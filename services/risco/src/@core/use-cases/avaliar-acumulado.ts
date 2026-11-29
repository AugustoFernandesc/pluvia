import { Inject, Injectable, Logger } from '@nestjs/common';

import { avaliarAcumulado, maisGrave } from '@domain/avaliacao';
import { Envelope, criarEnvelope } from '@domain/evento';
import { REPOSITORIO_PANORAMAS, RepositorioPanoramas } from '@domain/panorama';
import {
  REPOSITORIO_AVALIACOES,
  RepositorioAvaliacoes,
  ResultadoDaAvaliacao,
} from '@domain/sinalizacao';

import { EventoInvalido } from './projetar-evento';

export const ROTA_SINALIZACAO_EMITIDA = 'risco.sinalizacao.emitida';
const JANELA_72H = 'H72';

export type ResultadoDoAvaliador = ResultadoDaAvaliacao | 'ignorado' | 'sem-panorama';

/**
 * Comando disparado pelo AcumuladoAtualizado do Monitoramento (fila
 * risco.avaliador). Se o acumulado de 72 h pede um nível mais grave que o
 * atual da região, grava a sinalização e o SinalizacaoEmitida na outbox, na
 * mesma transação. O panorama muda depois, pelo projetor.
 */
@Injectable()
export class AvaliarAcumulado {
  private readonly logger = new Logger(AvaliarAcumulado.name);

  constructor(
    @Inject(REPOSITORIO_AVALIACOES) private readonly avaliacoes: RepositorioAvaliacoes,
    @Inject(REPOSITORIO_PANORAMAS) private readonly panoramas: RepositorioPanoramas,
  ) {}

  async executar(envelope: Envelope): Promise<ResultadoDoAvaliador> {
    if (envelope.tipo !== 'AcumuladoAtualizado') return 'ignorado';
    const { regiaoId, janela, valorMm } = envelope.dados as {
      regiaoId?: unknown;
      janela?: unknown;
      valorMm?: unknown;
    };
    if (typeof regiaoId !== 'string' || typeof janela !== 'string' || typeof valorMm !== 'number' || !Number.isFinite(valorMm)) {
      throw new EventoInvalido('AcumuladoAtualizado sem regiaoId, janela ou valorMm válido.');
    }
    if (janela !== JANELA_72H) return 'ignorado';

    // O banco de escrita não tem cópia das regiões: quem sabe se ela existe é o panorama.
    const panorama = await this.panoramas.obter(regiaoId);
    if (!panorama) {
      this.logger.warn(`Sem panorama para a região ${regiaoId}, acumulado ${envelope.id} descartado.`);
      return 'sem-panorama';
    }

    // Nível atual: o do panorama, que é o que o painel mostra e não desce quando
    // alguém reconhece, ou o das sinalizações ABERTA, se for mais grave. As
    // abertas cobrem a emissão que o projetor ainda não aplicou no panorama.
    const { resultado, sinalizacao } = await this.avaliacoes.registrarAvaliacao(envelope, regiaoId, (nivelDasAbertas) => {
      const agora = new Date();
      const nivelAtual = maisGrave(panorama.nivelAtencao, nivelDasAbertas);
      const nova = avaliarAcumulado({ regiaoId, valorMm, nivelAtual, agora });
      if (!nova) return null;
      const evento = criarEnvelope(
        'SinalizacaoEmitida',
        {
          sinalizacaoId: nova.id,
          regiaoId,
          nivelAtencao: nova.nivelAtencao,
          origem: nova.origem,
          motivo: nova.motivo,
        },
        agora,
        envelope.correlationId,
        envelope.id,
      );
      return { sinalizacao: nova, eventos: [{ routingKey: ROTA_SINALIZACAO_EMITIDA, envelope: evento }] };
    });

    if (resultado === 'emitida') {
      this.logger.log(`Região ${regiaoId}: ${sinalizacao?.motivo}, sinalização ${sinalizacao?.id} em ${sinalizacao?.nivelAtencao}.`);
    } else if (resultado === 'repetido') {
      this.logger.log(`Acumulado ${envelope.id} já avaliado, ignorado.`);
    }
    return resultado;
  }
}
