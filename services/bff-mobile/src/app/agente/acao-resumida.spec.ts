import { periodo, resumirAcao } from './acao-resumida';

const ACAO = 'b0028930-9c3a-4022-8cd6-18365fa56c49';

describe('resumirAcao', () => {
  it('passa só os links do agente, reescritos para o BFF Mobile, sem cancelar', () => {
    const resumo = resumirAcao(
      {
        id: ACAO,
        regiaoId: 'r1',
        tipo: 'LIMPEZA_DRENAGEM',
        data: '2026-12-03',
        turno: 'MANHA',
        estado: 'CONFIRMADA',
        equipeId: 'e1',
        _links: {
          self: { href: `/v1/acoes/${ACAO}` },
          iniciar: { href: `/v1/acoes/${ACAO}/inicio`, method: 'POST' },
          cancelar: { href: `/v1/acoes/${ACAO}/cancelamento`, method: 'POST' },
        },
      },
      'Zona Norte',
    );
    expect(resumo).toEqual({
      id: ACAO,
      titulo: 'Limpeza de drenagem · Zona Norte',
      quando: '03/12, manhã',
      estado: 'CONFIRMADA',
      resultado: null,
      _links: {
        self: { href: `/mobile/v1/acoes/${ACAO}` },
        iniciar: { href: `/mobile/v1/acoes/${ACAO}/inicio`, method: 'POST' },
      },
    });
  });
});

describe('periodo', () => {
  it('usa o dia de Lavras (UTC-3) e uma semana para SEMANA', () => {
    const agora = new Date('2026-12-01T01:30:00Z'); // ainda 30/11 em Lavras
    expect(periodo('HOJE', agora)).toEqual({ dataDe: '2026-11-30', dataAte: '2026-11-30' });
    expect(periodo('SEMANA', agora)).toEqual({ dataDe: '2026-11-30', dataAte: '2026-12-06' });
  });
});
