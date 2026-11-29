import { DocumentoPanorama, aplicarEmissao, aplicarReconhecimento, contarAbertas } from './panorama';

const documento: DocumentoPanorama = {
  fatores: [],
  sinalizacoes: [
    { id: 'a', estado: 'ABERTA', nivel: 'ATENCAO' },
    { id: 'b', estado: 'ABERTA', nivel: 'OBSERVACAO' },
  ],
};

describe('aplicarReconhecimento', () => {
  it('troca só a sinalização reconhecida e não altera o original', () => {
    const novo = aplicarReconhecimento(documento, 'a', '2026-11-25T12:00:00Z');

    expect(novo.sinalizacoes).toEqual([
      { id: 'a', estado: 'RECONHECIDA', nivel: 'ATENCAO', reconhecidaEm: '2026-11-25T12:00:00Z' },
      { id: 'b', estado: 'ABERTA', nivel: 'OBSERVACAO' },
    ]);
    expect(contarAbertas(novo)).toBe(1);
    expect(contarAbertas(documento)).toBe(2);
  });

  it('acrescenta a sinalização se o panorama ainda não a conhecia', () => {
    const novo = aplicarReconhecimento(documento, 'c', '2026-11-25T12:00:00Z');

    expect(novo.sinalizacoes).toHaveLength(3);
    expect(novo.sinalizacoes[2]).toMatchObject({ id: 'c', estado: 'RECONHECIDA' });
  });
});

describe('aplicarEmissao', () => {
  const estado = { nivelAtencao: 'OBSERVACAO' as const, documento };

  it('inclui a sinalização aberta e sobe o nível quando o emitido é mais grave', () => {
    const novo = aplicarEmissao(estado, 'c', 'ALTA_ATENCAO');

    expect(novo.nivelAtencao).toBe('ALTA_ATENCAO');
    expect(novo.documento.sinalizacoes).toHaveLength(3);
    expect(novo.documento.sinalizacoes[2]).toEqual({ id: 'c', estado: 'ABERTA', nivel: 'ALTA_ATENCAO' });
    expect(contarAbertas(novo.documento)).toBe(3);
    expect(estado.documento.sinalizacoes).toHaveLength(2);
  });

  it('não baixa o nível do panorama', () => {
    expect(aplicarEmissao(estado, 'c', 'NORMAL').nivelAtencao).toBe('OBSERVACAO');
  });

  it('não duplica uma sinalização que o panorama já conhece', () => {
    expect(aplicarEmissao(estado, 'a', 'ATENCAO').documento.sinalizacoes).toHaveLength(2);
  });
});
