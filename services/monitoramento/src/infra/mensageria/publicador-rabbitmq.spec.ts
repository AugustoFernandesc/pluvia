import { ChannelModel, ConfirmChannel } from 'amqplib';

import { EventoParaPublicar } from '@domain/evento';

import { ConexaoRabbitMQ } from './conexao-rabbitmq';
import { LIMITE_PUBLICACAO_MS, PublicadorRabbitMQ } from './publicador-rabbitmq';

const evento: EventoParaPublicar = {
  routingKey: 'monitoramento.acumulado.atualizado',
  envelope: {
    id: '5f0c8a1e-7b2d-4c3e-9f10-2a3b4c5d6e7f',
    tipo: 'AcumuladoAtualizado',
    versao: 1,
    origem: 'monitoramento',
    ocorridoEm: '2026-11-29T12:00:00.000Z',
    correlationId: '5f0c8a1e-7b2d-4c3e-9f10-2a3b4c5d6e70',
    causationId: null,
    dados: {},
  },
};

/** Broker que aceita a conexão mas nunca confirma, como num alarme de memória. */
function brokerQueNaoConfirma() {
  const canal = {
    publish: jest.fn(),
    waitForConfirms: jest.fn(() => new Promise<void>(() => undefined)),
    on: jest.fn(),
    close: jest.fn(() => Promise.resolve()),
  };
  const conexao = { createConfirmChannel: jest.fn(async () => canal as unknown as ConfirmChannel) };
  const rabbit = { conectar: jest.fn(async () => conexao as unknown as ChannelModel) };
  return { canal, conexao, rabbit: rabbit as unknown as ConexaoRabbitMQ };
}

describe('PublicadorRabbitMQ', () => {
  afterEach(() => jest.useRealTimers());

  it('desiste e rejeita quando o broker não confirma dentro do limite', async () => {
    jest.useFakeTimers();
    const { canal, rabbit } = brokerQueNaoConfirma();
    const publicador = new PublicadorRabbitMQ(rabbit);

    const publicacao = publicador.publicar([evento]);
    const resultado = expect(publicacao).rejects.toThrow('não confirmou');
    await jest.advanceTimersByTimeAsync(LIMITE_PUBLICACAO_MS);

    await resultado;
    expect(canal.close).toHaveBeenCalled();
  });

  it('abre um canal só quando duas publicações começam juntas', async () => {
    const { canal, conexao, rabbit } = brokerQueNaoConfirma();
    canal.waitForConfirms.mockResolvedValue(undefined);
    const publicador = new PublicadorRabbitMQ(rabbit);

    await Promise.all([publicador.publicar([evento]), publicador.publicar([evento])]);

    expect(conexao.createConfirmChannel).toHaveBeenCalledTimes(1);
    expect(canal.publish).toHaveBeenCalledTimes(2);
  });
});
