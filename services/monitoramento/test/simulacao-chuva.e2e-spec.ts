import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
  RabbitMQContainer,
  StartedRabbitMQContainer,
} from '@testcontainers/rabbitmq';
import { Channel, ChannelModel, ConsumeMessage, connect } from 'amqplib';
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { RepublicadorAcumulados } from '@infra/mensageria/republicador-acumulados';
import { configurarApp } from '@ioc/configurar-app';

import { IMAGEM_TIMESCALE } from './imagens';

const VHOST = 'pluvia';
const ROTA = 'monitoramento.acumulado.atualizado';
const BAIXADA = '6f1c2a10-0000-4000-8000-000000000003';
const ALTO = '6f1c2a10-0000-4000-8000-000000000004';

interface Envelope {
  id: string;
  tipo: string;
  versao: number;
  origem: string;
  ocorridoEm: string;
  correlationId: string;
  causationId: string | null;
  dados: { regiaoId: string; janela: string; valorMm: number; calculadoEm: string };
}

/** Cria no broker de teste os exchanges de infra/rabbitmq/definitions.json. */
async function criarExchanges(url: string): Promise<void> {
  const caminho = join(__dirname, '..', '..', '..', 'infra', 'rabbitmq', 'definitions.json');
  const definicoes: { exchanges: { name: string; type: string; durable: boolean }[] } =
    JSON.parse(readFileSync(caminho, 'utf8'));
  const conexao = await connect(url);
  const canal = await conexao.createChannel();
  for (const e of definicoes.exchanges) {
    await canal.assertExchange(e.name, e.type, { durable: e.durable });
  }
  await conexao.close();
}

/** Pergunta de novo a cada 100 ms, por até 5 s, até a condição valer. */
async function esperarAte(condicao: () => boolean): Promise<void> {
  const limite = Date.now() + 5000;
  while (!condicao() && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

/**
 * A simulação de ponta a ponta dentro do Monitoramento: a rota grava a
 * leitura, soma as últimas 72 horas e o evento chega numa fila ligada à chave
 * monitoramento.acumulado.atualizado, como chegaria na risco.avaliador.
 */
describe('POST /v1/simulacoes/chuva (e2e)', () => {
  let banco: StartedPostgreSqlContainer;
  let rabbit: StartedRabbitMQContainer;
  let app: INestApplication;
  let conexao: ChannelModel;
  let canal: Channel;
  const recebidos: Envelope[] = [];

  beforeAll(async () => {
    [banco, rabbit] = await Promise.all([
      new PostgreSqlContainer(IMAGEM_TIMESCALE).start(),
      new RabbitMQContainer('rabbitmq:4.1-management-alpine')
        .withEnvironment({ RABBITMQ_DEFAULT_VHOST: VHOST })
        .start(),
    ]);
    const url = `${rabbit.getAmqpUrl()}/${VHOST}`;
    await criarExchanges(url);

    conexao = await connect(url);
    canal = await conexao.createChannel();
    const { queue } = await canal.assertQueue('', { exclusive: true });
    await canal.bindQueue(queue, 'pluvia.eventos', ROTA);
    await canal.consume(queue, (msg: ConsumeMessage | null) => {
      if (msg) recebidos.push(JSON.parse(msg.content.toString()));
    }, { noAck: true });

    process.env.POSTGRES_HOST = banco.getHost();
    process.env.POSTGRES_PORT = String(banco.getPort());
    process.env.POSTGRES_DB = banco.getDatabase();
    process.env.POSTGRES_USER = banco.getUsername();
    process.env.POSTGRES_PASSWORD = banco.getPassword();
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
    await Promise.all([banco?.stop(), rabbit?.stop()]);
  });

  beforeEach(() => {
    recebidos.length = 0;
  });

  /**
   * Simula e espera o evento do próprio pedido chegar na fila. Sem isso, o
   * evento de um teste pode chegar depois do beforeEach do seguinte.
   */
  async function simular(corpo: { regiaoId: string; valorMm: number }) {
    const requestId = randomUUID();
    const resposta = await request(app.getHttpServer())
      .post('/v1/simulacoes/chuva')
      .set('X-Request-ID', requestId)
      .send(corpo);
    await esperarAte(() => recebidos.some((e) => e.correlationId === requestId));
    return { resposta, requestId };
  }

  it('responde 201 com o acumulado de 72 horas, que soma as leituras da região', async () => {
    const { resposta: primeira } = await simular({ regiaoId: BAIXADA, valorMm: 40 });
    expect(primeira.status).toBe(201);
    expect(primeira.body).toEqual({
      regiaoId: BAIXADA,
      janela: 'H72',
      valorMm: 40,
      calculadoEm: expect.any(String),
    });

    const { resposta: segunda } = await simular({ regiaoId: BAIXADA, valorMm: 30 });
    expect(segunda.status).toBe(201);
    expect(segunda.body.valorMm).toBe(70);
  });

  it('deixa fora da soma a leitura com mais de 72 horas', async () => {
    await app.get(DataSource).query(
      `INSERT INTO leituras_chuva (id, regiao_id, valor_mm, origem, medida_em)
       VALUES ($1, $2, 50, 'SIMULADA', now() - interval '73 hours')`,
      [randomUUID(), ALTO],
    );

    const { resposta } = await simular({ regiaoId: ALTO, valorMm: 10.5 });

    expect(resposta.status).toBe(201);
    expect(resposta.body.valorMm).toBe(10.5);
  });

  it('publica AcumuladoAtualizado com os dados da resposta e o X-Request-ID como correlationId', async () => {
    const { resposta, requestId } = await simular({ regiaoId: BAIXADA, valorMm: 5 });

    expect(recebidos).toHaveLength(1);
    expect(recebidos[0]).toEqual({
      id: expect.any(String),
      tipo: 'AcumuladoAtualizado',
      versao: 1,
      origem: 'monitoramento',
      ocorridoEm: resposta.body.calculadoEm,
      correlationId: requestId,
      causationId: null,
      dados: resposta.body,
    });
    expect(resposta.body.valorMm).toBe(75);
  });

  it('responde 400 em problem+json para corpo inválido, sem publicar', async () => {
    const http = request(app.getHttpServer());

    const semRegiao = await http.post('/v1/simulacoes/chuva').send({ valorMm: 40 });
    const valorAlto = await http.post('/v1/simulacoes/chuva').send({ regiaoId: BAIXADA, valorMm: 301 });
    await new Promise((r) => setTimeout(r, 500));

    for (const r of [semRegiao, valorAlto]) {
      expect(r.status).toBe(400);
      expect(r.headers['content-type']).toContain('application/problem+json');
    }
    expect(recebidos).toHaveLength(0);
  });

  it('o republicador publica o acumulado atual de cada região com leitura na janela', async () => {
    const publicados = await app.get(RepublicadorAcumulados).republicar();
    await esperarAte(() => recebidos.length >= 2);

    expect(publicados).toBe(2);
    const porRegiao = Object.fromEntries(recebidos.map((e) => [e.dados.regiaoId, e.dados.valorMm]));
    expect(porRegiao).toEqual({ [BAIXADA]: 75, [ALTO]: 10.5 });
    expect(new Set(recebidos.map((e) => e.id)).size).toBe(2);
  });

  it('responde 201 mesmo com o RabbitMQ fora do ar', async () => {
    await conexao.close().catch(() => undefined);
    await rabbit.stop();

    const resposta = await request(app.getHttpServer())
      .post('/v1/simulacoes/chuva')
      .send({ regiaoId: ALTO, valorMm: 1 });

    expect(resposta.status).toBe(201);
    expect(resposta.body.valorMm).toBe(11.5);
  });
});
