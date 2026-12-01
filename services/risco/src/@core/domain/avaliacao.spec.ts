import { avaliarAcumulado, maisGrave, nivelPorAcumulado72h } from './avaliacao';

const REGIAO = '6f1c2a10-0000-4000-8000-000000000004';
const AGORA = new Date('2026-11-29T12:00:00Z');

describe('nivelPorAcumulado72h', () => {
  it.each([
    [0, 'NORMAL'],
    [29.99, 'NORMAL'],
    [30, 'OBSERVACAO'],
    [59.99, 'OBSERVACAO'],
    [60, 'ATENCAO'],
    [89.99, 'ATENCAO'],
    [90, 'ALTA_ATENCAO'],
    [300, 'ALTA_ATENCAO'],
  ])('%p mm em 72 h dá %s', (valorMm, nivel) => {
    expect(nivelPorAcumulado72h(valorMm)).toBe(nivel);
  });
});

describe('maisGrave', () => {
  it('devolve o nível mais grave dos dois', () => {
    expect(maisGrave('NORMAL', 'ATENCAO')).toBe('ATENCAO');
    expect(maisGrave('ALTA_ATENCAO', 'OBSERVACAO')).toBe('ALTA_ATENCAO');
    expect(maisGrave('OBSERVACAO', 'OBSERVACAO')).toBe('OBSERVACAO');
  });
});

describe('avaliarAcumulado', () => {
  it('emite sinalização observada e aberta quando o nível calculado é mais grave', () => {
    const sinalizacao = avaliarAcumulado({ regiaoId: REGIAO, valorMm: 70, nivelAtual: 'NORMAL', agora: AGORA });

    expect(sinalizacao).toEqual({
      id: expect.any(String),
      regiaoId: REGIAO,
      origem: 'OBSERVADO',
      nivelAtencao: 'ATENCAO',
      motivo: 'Acumulado de 70 mm em 72 horas',
      fatores: [{ tipo: 'ACUMULADO_CHUVA', descricao: '70 mm nas últimas 72 horas', fonte: 'monitoramento' }],
      estado: 'ABERTA',
      emitidaEm: AGORA,
      reconhecidaPor: null,
      reconhecidaEm: null,
      encerradaEm: null,
    });
  });

  it('escreve o valor com vírgula decimal', () => {
    const sinalizacao = avaliarAcumulado({ regiaoId: REGIAO, valorMm: 32.5, nivelAtual: 'NORMAL', agora: AGORA });

    expect(sinalizacao?.motivo).toBe('Acumulado de 32,5 mm em 72 horas');
  });

  it.each([
    [65, 'ATENCAO'],
    [40, 'ATENCAO'],
    [10, 'NORMAL'],
  ] as const)('não emite com %p mm quando a região já está em %s', (valorMm, nivelAtual) => {
    expect(avaliarAcumulado({ regiaoId: REGIAO, valorMm, nivelAtual, agora: AGORA })).toBeNull();
  });
});
