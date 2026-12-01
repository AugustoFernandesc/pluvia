import { Acao, TransicaoInvalida, concluirExecucao, iniciarExecucao, lerConclusao, linksDaAcao } from './acao';

function acao(estado: Acao['estado']): Acao {
  return {
    id: '7c1e2a9e-3b0f-4a52-9d61-0f5a8b2e6c11',
    regiaoId: '6f1c2a10-0000-4000-8000-000000000001',
    sinalizacaoId: null,
    tipo: 'LIMPEZA_DRENAGEM',
    descricao: null,
    data: '2026-12-01',
    turno: 'MANHA',
    especialidade: 'DRENAGEM',
    categoriaRecurso: 'CAMINHAO_HIDROJATO',
    equipeSolicitadaId: null,
    estado,
    equipeId: '8a2b3c40-0000-4000-8000-000000000001',
    recursoId: '9b3c4d50-0000-4000-8000-000000000001',
    motivoRejeicao: null,
    motivoCancelamento: null,
    resultado: null,
    observacoes: null,
    criadaEm: '2026-11-29T10:00:00.000Z',
    atualizadaEm: '2026-11-29T10:00:00.000Z',
  };
}

describe('execução em campo', () => {
  const agora = new Date('2026-12-01T09:00:00.000Z');

  it('CONFIRMADA → EM_EXECUCAO → CONCLUIDA, com os links de cada estado', () => {
    const a = acao('CONFIRMADA');
    expect(Object.keys(linksDaAcao(a))).toEqual(['self', 'regiao', 'saga', 'iniciar', 'cancelar']);

    iniciarExecucao(a, agora);
    expect(a.estado).toBe('EM_EXECUCAO');
    expect(Object.keys(linksDaAcao(a))).toEqual(['self', 'regiao', 'saga', 'concluir']);

    concluirExecucao(a, { resultado: 'Bocas de lobo desobstruídas na rua principal.', observacoes: null }, agora);
    expect(a.estado).toBe('CONCLUIDA');
    expect(a.resultado).toBe('Bocas de lobo desobstruídas na rua principal.');
    expect(a.atualizadaEm).toBe(agora.toISOString());
    expect(Object.keys(linksDaAcao(a))).toEqual(['self', 'regiao', 'saga']);
  });

  it.each(['PENDENTE', 'REJEITADA', 'EM_EXECUCAO', 'CONCLUIDA', 'CANCELADA'] as const)(
    'não inicia ação %s',
    (estado) => {
      expect(() => iniciarExecucao(acao(estado), agora)).toThrow(TransicaoInvalida);
    },
  );

  it('não conclui ação que não está em execução', () => {
    expect(() => concluirExecucao(acao('CONFIRMADA'), { resultado: 'x'.repeat(20), observacoes: null }, agora))
      .toThrow(TransicaoInvalida);
  });

  it('exige resultado de 10 a 1000 caracteres', () => {
    expect(lerConclusao({ resultado: 'curto' })).toEqual(['resultado deve ter entre 10 e 1000 caracteres.']);
    expect(lerConclusao({ resultado: '  Canal limpo e liberado.  ', observacoes: ' ' }))
      .toEqual({ resultado: 'Canal limpo e liberado.', observacoes: null });
  });
});
