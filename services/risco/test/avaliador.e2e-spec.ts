import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  RabbitMQContainer,
  StartedRabbitMQContainer,
} from '@testcontainers/rabbitmq';
import { Channel, ChannelModel, connect } from 'amqplib';
import { randomUUID } from 'crypto';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { BANCO_ESCRITA } from '@infra/db/conn/data-source';
import { configurarApp } from '@ioc/configurar-app';

import { VHOST, criarTopologia, definirBanco, esperarAte, subirBanco } from './apoio';

const CENTRO = '6f1c2a10-0000-4000-8000-000000000001';
const NORTE = '6f1c2a10-0000-4000-8000-000000000002';
const LESTE = '6f1c2a10-0000-4000-8000-000000000004';
const OESTE = '6f1c2a10-0000-4000-8000-000000000005';
const SEM_PANORAMA = '6f1c2a10-0000-4000-8000-0000000000ff';

interface Envelope {
  id: string;
  tipo: string;
  correlationId: string;
  causationId: string | null;
  dados: Record<string, unknown>;
}

function acumulado(regiaoId: string, valorMm: number, janela = 'H72'): Envelope & Record<string, unknown> {
  const agora = new Date().toISOString();
  return {
    id: randomUUID(),
    tipo: 'AcumuladoAtualizado',
    versao: 1,
    origem: 'monitoramento',
    ocorridoEm: agora,
    correlationId: randomUUID(),
    causationId: null,
    dados: { regiaoId, janela, valorMm, calculadoEm: agora },
  };
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * B2 da simulação de chuva: o AcumuladoAtualizado do Monitoramento chega pela
 * fila risco.avaliador, vira sinalização no banco de escrita e, pelo
 * SinalizacaoEmitida, muda o nível do panorama no banco de leitura.
 */
describe('Avaliador do acumulado (e2e)', () => {
  let escrita: StartedPostgreSqlContainer;
  let leitura: StartedPostgreSqlContainer;
  let rabbit: StartedRabbitMQContainer;
  let app: INestApplication;
  let conexao: ChannelModel;
  let canal: Channel;
  const emitidas: Envelope[] = [];

  const publicar = (envelope: Envelope) =>
    canal.publish('pluvia.eventos', 'monitoramento.acumulado.atualizado', Buffer.from(JSON.stringify(envelope)));
  const sinalizacoesDa = async (regiaoId: string) =>
    (await request(app.getHttpServer()).get(`/v1/sinalizacoes?regiaoId=${regiaoId}`)).body as {
      total: number;
      itens: Record<string, unknown>[];
    };
  const panoramaDa = async (regiaoId: string) =>
    (await request(app.getHttpServer()).get(`/v1/panoramas/${regiaoId}`)).body;

  beforeAll(async () => {
    [escrita, leitura, rabbit] = await Promise.all([
      subirBanco('escrita'),
      subirBanco('leitura'),
      new RabbitMQContainer('rabbitmq:4.1-management-alpine')
        .withEnvironment({ RABBITMQ_DEFAULT_VHOST: VHOST })
        .start(),
    ]);
    const url = `${rabbit.getAmqpUrl()}/${VHOST}`;
    await criarTopologia(url, ['risco.projetor', 'risco.avaliador']);

    conexao = await connect(url);
    canal = await conexao.createChannel();
    const { queue } = await canal.assertQueue('', { exclusive: true });
    await canal.bindQueue(queue, 'pluvia.eventos', 'risco.sinalizacao.emitida');
    await canal.consume(queue, (msg) => {
      if (msg) emitidas.push(JSON.parse(msg.content.toString()));
    }, { noAck: true });

    definirBanco('ESCRITA', escrita);
    definirBanco('LEITURA', leitura);
    process.env.RABBITMQ_HOST = rabbit.getHost();
    process.env.RABBITMQ_PORT = String(rabbit.getMappedPort(5672));
    process.env.RABBITMQ_VHOST = VHOST;
    process.env.RABBITMQ_USER = 'guest';
    process.env.RABBITMQ_PASSWORD = 'guest';
    process.env.PORT = '3000';

    const { AppModule } = await import('@ioc/app.module');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await conexao?.close().catch(() => undefined);
    await Promise.all([escrita?.stop(), leitura?.stop(), rabbit?.stop()]);
  });

  it('70 mm em 72 h levam a Zona Leste de NORMAL a ATENCAO, com sinalização e panorama', async () => {
    expect((await panoramaDa(LESTE)).nivelAtencao).toBe('NORMAL');
    const evento = acumulado(LESTE, 70);

    publicar(evento);
    const panorama = await esperarAte(() => panoramaDa(LESTE), (p) => p.nivelAtencao === 'ATENCAO');

    expect(panorama.nivelAtencao).toBe('ATENCAO');
    expect(panorama.sinalizacoesAbertas).toBe(1);
    const { total, itens } = await sinalizacoesDa(LESTE);
    expect(total).toBe(1);
    expect(itens[0]).toMatchObject({
      origem: 'OBSERVADO',
      nivelAtencao: 'ATENCAO',
      estado: 'ABERTA',
      motivo: 'Acumulado de 70 mm em 72 horas',
      fatores: [{ tipo: 'ACUMULADO_CHUVA', descricao: '70 mm nas últimas 72 horas', fonte: 'monitoramento' }],
    });
    expect(panorama.sinalizacoes).toContainEqual({ id: itens[0].id, estado: 'ABERTA', nivel: 'ATENCAO' });

    expect(emitidas).toHaveLength(1);
    expect(emitidas[0]).toMatchObject({
      tipo: 'SinalizacaoEmitida',
      correlationId: evento.correlationId,
      causationId: evento.id,
      dados: {
        sinalizacaoId: itens[0].id,
        regiaoId: LESTE,
        nivelAtencao: 'ATENCAO',
        origem: 'OBSERVADO',
        motivo: 'Acumulado de 70 mm em 72 horas',
      },
    });
  });

  it('não emite de novo com o mesmo envelope nem com o mesmo valor republicado', async () => {
    const repetido = acumulado(LESTE, 70);

    publicar(repetido);
    publicar(repetido);
    publicar(acumulado(LESTE, 70));
    await pausa(1500);

    expect((await sinalizacoesDa(LESTE)).total).toBe(1);
  });

  it('depois que a sinalização é reconhecida, o mesmo acumulado não emite outra', async () => {
    const [aberta] = (await sinalizacoesDa(LESTE)).itens;
    const reconhecida = await request(app.getHttpServer()).post(`/v1/sinalizacoes/${aberta.id}/reconhecimento`);
    expect(reconhecida.status).toBe(200);
    await esperarAte(() => panoramaDa(LESTE), (p) => p.sinalizacoesAbertas === 0);

    publicar(acumulado(LESTE, 70));
    await pausa(1500);

    expect((await sinalizacoesDa(LESTE)).total).toBe(1);
    expect((await panoramaDa(LESTE)).nivelAtencao).toBe('ATENCAO');
  });

  it('uma sinalização reconhecida antiga não segura o nível: vale o do panorama', async () => {
    // Como nos dados da demo: a Zona Norte tem uma sinalização de Atenção já
    // reconhecida, mas o panorama da região está Normal.
    await app.get<DataSource>(getDataSourceToken(BANCO_ESCRITA)).query(
      `INSERT INTO sinalizacoes (id, regiao_id, origem, nivel_atencao, motivo, fatores, estado, emitida_em, reconhecida_em)
       VALUES ($1, $2, 'OBSERVADO', 'ATENCAO', 'Antiga', '[]', 'RECONHECIDA', now() - interval '3 days', now() - interval '2 days')`,
      [randomUUID(), NORTE],
    );
    expect((await panoramaDa(NORTE)).nivelAtencao).toBe('NORMAL');

    publicar(acumulado(NORTE, 35));
    const panorama = await esperarAte(() => panoramaDa(NORTE), (p) => p.nivelAtencao === 'OBSERVACAO');

    expect(panorama.nivelAtencao).toBe('OBSERVACAO');
  });

  it('não emite quando o nível calculado é igual ao atual e emite quando é mais grave', async () => {
    const antes = (await sinalizacoesDa(CENTRO)).total;

    publicar(acumulado(CENTRO, 65));
    await pausa(1500);
    expect((await sinalizacoesDa(CENTRO)).total).toBe(antes);

    publicar(acumulado(CENTRO, 95));
    const panorama = await esperarAte(() => panoramaDa(CENTRO), (p) => p.nivelAtencao === 'ALTA_ATENCAO');
    expect(panorama.nivelAtencao).toBe('ALTA_ATENCAO');
    expect((await sinalizacoesDa(CENTRO)).total).toBe(antes + 1);
  });

  it('descarta região sem panorama e janela diferente de H72, e segue consumindo', async () => {
    publicar(acumulado(SEM_PANORAMA, 120));
    publicar(acumulado(OESTE, 120, 'H24'));
    await pausa(1500);

    expect((await sinalizacoesDa(SEM_PANORAMA)).total).toBe(0);
    expect((await panoramaDa(OESTE)).nivelAtencao).toBe('NORMAL');

    publicar(acumulado(OESTE, 35));
    const panorama = await esperarAte(() => panoramaDa(OESTE), (p) => p.nivelAtencao === 'OBSERVACAO');
    expect(panorama.nivelAtencao).toBe('OBSERVACAO');
  });
});
