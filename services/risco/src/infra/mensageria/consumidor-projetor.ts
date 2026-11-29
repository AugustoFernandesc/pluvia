import { Injectable, Logger } from '@nestjs/common';

import { Envelope } from '@domain/evento';
import { ProjetarEvento } from '@use-cases/projetar-evento';

import { ConexaoRabbitMQ } from './conexao-rabbitmq';
import { ConsumidorDeFila } from './consumidor-de-fila';

/** Fila declarada em infra/rabbitmq/definitions.json, ligada a risco.sinalizacao.*. */
export const FILA_PROJETOR = 'risco.projetor';

/** Consome a fila risco.projetor e atualiza o banco de leitura. */
@Injectable()
export class ConsumidorProjetor extends ConsumidorDeFila {
  protected readonly fila = FILA_PROJETOR;
  protected readonly logger = new Logger(ConsumidorProjetor.name);

  constructor(
    rabbit: ConexaoRabbitMQ,
    private readonly projetar: ProjetarEvento,
  ) {
    super(rabbit);
  }

  protected processar(envelope: Envelope): Promise<unknown> {
    return this.projetar.executar(envelope);
  }
}
