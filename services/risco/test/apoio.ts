import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { connect } from 'amqplib';
import { readFileSync } from 'fs';
import { join } from 'path';

export const VHOST = 'pluvia';

interface Definicoes {
  exchanges: { name: string; type: string; durable: boolean }[];
  queues: { name: string; durable: boolean; arguments: Record<string, unknown> }[];
  bindings: { source: string; destination: string; routing_key: string }[];
}

/**
 * Cria no broker de teste a mesma topologia do RabbitMQ do projeto, lida do
 * infra/rabbitmq/definitions.json: os exchanges, as filas pedidas e as
 * ligações delas. O serviço não declara nada; ele usa o que já existe.
 */
export async function criarTopologia(url: string, filas: string[]): Promise<void> {
  const caminho = join(__dirname, '..', '..', '..', 'infra', 'rabbitmq', 'definitions.json');
  const definicoes: Definicoes = JSON.parse(readFileSync(caminho, 'utf8'));
  const conexao = await connect(url);
  const canal = await conexao.createChannel();
  for (const e of definicoes.exchanges) {
    await canal.assertExchange(e.name, e.type, { durable: e.durable });
  }
  for (const q of definicoes.queues.filter((q) => filas.includes(q.name))) {
    await canal.assertQueue(q.name, { durable: q.durable, arguments: q.arguments });
  }
  for (const b of definicoes.bindings.filter((b) => filas.includes(b.destination))) {
    await canal.bindQueue(b.destination, b.source, b.routing_key);
  }
  await conexao.close();
}

export function subirBanco(nome: string): Promise<StartedPostgreSqlContainer> {
  return new PostgreSqlContainer('postgres:17-alpine')
    .withDatabase(`risco_${nome}`)
    .withUsername(`risco_${nome}`)
    .withPassword(`senha-${nome}`)
    .start();
}

export function definirBanco(prefixo: 'ESCRITA' | 'LEITURA', banco: StartedPostgreSqlContainer): void {
  process.env[`POSTGRES_${prefixo}_HOST`] = banco.getHost();
  process.env[`POSTGRES_${prefixo}_PORT`] = String(banco.getPort());
  process.env[`POSTGRES_${prefixo}_DB`] = banco.getDatabase();
  process.env[`POSTGRES_${prefixo}_USER`] = banco.getUsername();
  process.env[`POSTGRES_${prefixo}_PASSWORD`] = banco.getPassword();
}

/** Pergunta de novo a cada 200 ms, por até 5 s, até a condição valer. */
export async function esperarAte<T>(consulta: () => Promise<T>, condicao: (valor: T) => boolean): Promise<T> {
  const limite = Date.now() + 5000;
  for (;;) {
    const valor = await consulta();
    if (condicao(valor) || Date.now() > limite) return valor;
    await new Promise((r) => setTimeout(r, 200));
  }
}
