import { generateKeyPairSync } from 'node:crypto';
import { AddressInfo } from 'node:net';
import { createServer, Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import jwt from 'jsonwebtoken';

import { configurarApp } from '@ioc/configurar-app';

export const issuer = 'http://issuer.test/realms/pluvia';
export const audience = 'pluvia-bff-mobile';
export const kid = 'unit-test-rsa-key';

export const EQUIPE_DO_AGENTE = '8a2b3c40-0000-4000-8000-000000000001';
export const ACAO_DA_EQUIPE = 'b0028930-9c3a-4022-8cd6-18365fa56c49';
export const ACAO_DE_OUTRA_EQUIPE = 'c1139a41-0000-4000-8000-000000000009';

const acaoFalsa = (id: string, equipeId: string) => ({
  id,
  regiaoId: '6f1c2a10-0000-4000-8000-000000000001',
  tipo: 'LIMPEZA_DRENAGEM',
  data: '2026-12-01',
  turno: 'MANHA',
  estado: 'CONFIRMADA',
  equipeId,
  _links: { self: { href: `/v1/acoes/${id}` }, iniciar: { href: `/v1/acoes/${id}/inicio`, method: 'POST' } },
});
const ACOES_FALSAS: Record<string, ReturnType<typeof acaoFalsa>> = {
  [ACAO_DA_EQUIPE]: acaoFalsa(ACAO_DA_EQUIPE, EQUIPE_DO_AGENTE),
  [ACAO_DE_OUTRA_EQUIPE]: acaoFalsa(ACAO_DE_OUTRA_EQUIPE, '8a2b3c40-0000-4000-8000-000000000002'),
};

export interface BffTestContext {
  app: INestApplication;
  signToken(roles: string[], expiration?: number, claims?: Record<string, unknown>): Promise<string>;
  /** Requests received by the fake upstream services (Operações, Território). */
  upstream: { method: string; url: string }[];
  close(): Promise<void>;
}

export async function startBffForAuthTests(): Promise<BffTestContext> {
  const keyPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicJwk = keyPair.publicKey.export({ format: 'jwk' });
  const upstream: { method: string; url: string }[] = [];
  const server: Server = createServer((request, response) => {
    const url = request.url ?? '';
    if (url.startsWith('/jwks')) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }] }));
      return;
    }
    upstream.push({ method: request.method ?? 'GET', url });
    const acao = ACOES_FALSAS[url.split('/')[3] ?? ''];
    if (url.startsWith('/v1/acoes/') && acao) {
      const estado = url.endsWith('/inicio') ? 'EM_EXECUCAO' : acao.estado;
      response.writeHead(200, { 'content-type': 'application/hal+json' });
      response.end(JSON.stringify({ ...acao, estado }));
      return;
    }
    response.writeHead(404, { 'content-type': 'application/problem+json' });
    response.end(JSON.stringify({ status: 404 }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const jwksPort = (server.address() as AddressInfo).port;

  process.env.PORT = '3000';
  process.env.KEYCLOAK_ISSUER = issuer;
  process.env.KEYCLOAK_JWKS_URL = `http://127.0.0.1:${jwksPort}/jwks`;
  process.env.OIDC_AUDIENCE = audience;
  process.env.OPERACOES_URL = `http://127.0.0.1:${jwksPort}`;

  const { AppModule } = await import('@ioc/app.module');
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  configurarApp(app);
  await app.init();

  return {
    app,
    upstream,
    async signToken(roles: string[], expiration = 300, claims: Record<string, unknown> = {}): Promise<string> {
      return jwt.sign(
        { realm_access: { roles }, ...claims },
        keyPair.privateKey,
        {
          algorithm: 'RS256',
          keyid: kid,
          issuer,
          audience,
          subject: 'test-user',
          expiresIn: expiration,
        },
      );
    },
    async close(): Promise<void> {
      await app.close();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
