import { PedidoInvalido, validarSimulacao } from './leitura-chuva';

const REGIAO = '6f1c2a10-0000-4000-8000-000000000003';

describe('validarSimulacao', () => {
  it('aceita região UUID e chuva entre 0 e 300 mm', () => {
    expect(validarSimulacao({ regiaoId: REGIAO, valorMm: 40 })).toEqual({
      regiaoId: REGIAO,
      valorMm: 40,
    });
    expect(validarSimulacao({ regiaoId: REGIAO, valorMm: 300 }).valorMm).toBe(300);
    expect(validarSimulacao({ regiaoId: REGIAO, valorMm: 0.5 }).valorMm).toBe(0.5);
  });

  it.each([undefined, null, 'texto', 42])('rejeita corpo que não é objeto: %p', (corpo) => {
    expect(() => validarSimulacao(corpo)).toThrow(PedidoInvalido);
  });

  it.each([undefined, '', 'nao-e-uuid', 123])('rejeita regiaoId inválido: %p', (regiaoId) => {
    expect(() => validarSimulacao({ regiaoId, valorMm: 40 })).toThrow('regiaoId');
  });

  it.each([undefined, null, '40', 0, -1, 300.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejeita valorMm inválido: %p',
    (valorMm) => {
      expect(() => validarSimulacao({ regiaoId: REGIAO, valorMm })).toThrow('valorMm');
    },
  );
});
