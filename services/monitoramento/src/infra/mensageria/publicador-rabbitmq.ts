import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfirmChannel } from 'amqplib';

import { EventoParaPublicar, PublicadorEventos } from '@domain/evento';

import { ConexaoRabbitMQ, EXCHANGE_EVENTOS } from './conexao-rabbitmq';

/**
 * Quanto a publicação espera pela confirmação do broker. Sem limite, um broker
 * que aceita a conexão e não confirma (alarme de memória ou disco) deixaria a
 * rota sem resposta e o republicador parado.
 */
export const LIMITE_PUBLICACAO_MS = 5000;

/** Publica em pluvia.eventos e só resolve depois que o broker confirma. */
@Injectable()
export class PublicadorRabbitMQ implements PublicadorEventos, OnModuleDestroy {
  private canal?: Promise<ConfirmChannel>;

  constructor(private readonly rabbit: ConexaoRabbitMQ) {}

  async publicar(eventos: EventoParaPublicar[]): Promise<void> {
    const pedido = this.obterCanal();
    let limite: NodeJS.Timeout | undefined;
    const estourou = new Promise<never>((_, rejeitar) => {
      limite = setTimeout(
        () => rejeitar(new Error(`RabbitMQ não confirmou em ${LIMITE_PUBLICACAO_MS / 1000} s.`)),
        LIMITE_PUBLICACAO_MS,
      );
    });
    try {
      await Promise.race([this.enviar(pedido, eventos), estourou]);
    } catch (erro) {
      // O canal pode estar em mau estado: descarta e fecha, e a próxima
      // publicação abre outro.
      if (this.canal === pedido) this.canal = undefined;
      void pedido.then((c) => c.close()).catch(() => undefined);
      throw erro;
    } finally {
      clearTimeout(limite);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.canal?.then((c) => c.close()).catch(() => undefined);
  }

  private async enviar(pedido: Promise<ConfirmChannel>, eventos: EventoParaPublicar[]): Promise<void> {
    const canal = await pedido;
    for (const { routingKey, envelope } of eventos) {
      canal.publish(EXCHANGE_EVENTOS, routingKey, Buffer.from(JSON.stringify(envelope)), {
        persistent: true,
        contentType: 'application/json',
        messageId: envelope.id,
        type: envelope.tipo,
        correlationId: envelope.correlationId,
        timestamp: Math.floor(Date.now() / 1000),
      });
    }
    await canal.waitForConfirms();
  }

  /** Guarda a promessa, para duas publicações simultâneas usarem o mesmo canal. */
  private obterCanal(): Promise<ConfirmChannel> {
    this.canal ??= this.abrirCanal();
    return this.canal;
  }

  private async abrirCanal(): Promise<ConfirmChannel> {
    const conexao = await this.rabbit.conectar();
    const canal = await conexao.createConfirmChannel();
    canal.on('error', () => undefined);
    canal.on('close', () => {
      // Só esquece o canal se ele ainda for o atual.
      void this.canal?.then((atual) => {
        if (atual === canal) this.canal = undefined;
      });
    });
    return canal;
  }
}
