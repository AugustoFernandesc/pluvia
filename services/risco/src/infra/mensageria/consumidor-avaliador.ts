import { Injectable, Logger } from '@nestjs/common';

import { Envelope } from '@domain/evento';
import { AvaliarAcumulado } from '@use-cases/avaliar-acumulado';

import { ConexaoRabbitMQ } from './conexao-rabbitmq';
import { ConsumidorDeFila } from './consumidor-de-fila';

/** Fila declarada em infra/rabbitmq/definitions.json, ligada a monitoramento.*. */
export const FILA_AVALIADOR = 'risco.avaliador';

/** Consome a fila risco.avaliador e decide, no banco de escrita, se emite sinalização. */
@Injectable()
export class ConsumidorAvaliador extends ConsumidorDeFila {
  protected readonly fila = FILA_AVALIADOR;
  protected readonly logger = new Logger(ConsumidorAvaliador.name);

  constructor(
    rabbit: ConexaoRabbitMQ,
    private readonly avaliar: AvaliarAcumulado,
  ) {
    super(rabbit);
  }

  protected processar(envelope: Envelope): Promise<unknown> {
    return this.avaliar.executar(envelope);
  }
}
