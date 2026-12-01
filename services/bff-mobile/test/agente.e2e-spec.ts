import request from 'supertest';

import {
  ACAO_DA_EQUIPE,
  ACAO_DE_OUTRA_EQUIPE,
  BffTestContext,
  EQUIPE_DO_AGENTE,
  startBffForAuthTests,
} from './jwt-test-support';

describe('BFF Mobile: field agent only acts on the own team actions', () => {
  let context: BffTestContext;
  let token: string;

  beforeAll(async () => {
    context = await startBffForAuthTests();
    token = await context.signToken(['AGENTE'], 300, { equipe_id: EQUIPE_DO_AGENTE });
  });

  afterAll(async () => {
    await context?.close();
  });

  it('starts an action of the own team and returns only agent links under /mobile/v1', async () => {
    const response = await request(context.app.getHttpServer())
      .post(`/mobile/v1/acoes/${ACAO_DA_EQUIPE}/inicio`)
      .set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.estado).toBe('EM_EXECUCAO');
    expect(response.body._links.self.href).toBe(`/mobile/v1/acoes/${ACAO_DA_EQUIPE}`);
    expect(context.upstream).toContainEqual({ method: 'POST', url: `/v1/acoes/${ACAO_DA_EQUIPE}/inicio` });
  });

  it('refuses with 403, without calling the transition, an action of another team', async () => {
    const response = await request(context.app.getHttpServer())
      .post(`/mobile/v1/acoes/${ACAO_DE_OUTRA_EQUIPE}/inicio`)
      .set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
    expect(context.upstream).not.toContainEqual({ method: 'POST', url: `/v1/acoes/${ACAO_DE_OUTRA_EQUIPE}/inicio` });
  });

  it('refuses with 403 an agent token without a team', async () => {
    const semEquipe = await context.signToken(['AGENTE']);
    const response = await request(context.app.getHttpServer())
      .get('/mobile/v1/minhas-acoes')
      .set('authorization', `Bearer ${semEquipe}`);
    expect(response.status).toBe(403);
  });

  it('refuses a GESTOR token: field transitions are for agents', async () => {
    const gestor = await context.signToken(['GESTOR'], 300, { equipe_id: EQUIPE_DO_AGENTE });
    const response = await request(context.app.getHttpServer())
      .post(`/mobile/v1/acoes/${ACAO_DA_EQUIPE}/inicio`)
      .set('authorization', `Bearer ${gestor}`);
    expect(response.status).toBe(403);
  });
});
