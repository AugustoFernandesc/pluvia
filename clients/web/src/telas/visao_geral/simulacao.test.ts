import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Painel } from './api';
import { esperarMudancaDeNivel } from './simulacao';

const REGIAO = '6f1c2a10-0000-4000-8000-000000000004';

function painelCom(nivelAtencao: string): Painel {
    return {
        regioes: [
            {
                regiaoId: REGIAO,
                nome: 'Zona Leste',
                codigo: null,
                geometria: null,
                nivelAtencao,
                sinalizacoesAbertas: 0,
                acoesAbertas: 0,
                atualizadoEm: '2026-11-29T12:00:00Z',
            },
        ],
        contadores: { porNivel: {}, sinalizacoesAbertas: 0, acoesEmAndamento: 0 },
        atualizadoEm: '2026-11-29T12:00:00Z',
        avisos: [],
    };
}

describe('esperarMudancaDeNivel', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('busca o painel a cada 2 s e devolve o nível novo assim que ele muda', async () => {
        vi.useFakeTimers();
        const buscar = vi
            .fn<() => Promise<Painel>>()
            .mockResolvedValueOnce(painelCom('NORMAL'))
            .mockResolvedValueOnce(painelCom('ATENCAO'));

        const resultado = esperarMudancaDeNivel(buscar, REGIAO, 'NORMAL');
        await vi.advanceTimersByTimeAsync(4000);

        await expect(resultado).resolves.toBe('ATENCAO');
        expect(buscar).toHaveBeenCalledTimes(2);
    });

    it('desiste depois de 30 s e devolve null se o nível não mudou', async () => {
        vi.useFakeTimers();
        const buscar = vi.fn<() => Promise<Painel>>().mockResolvedValue(painelCom('NORMAL'));

        const resultado = esperarMudancaDeNivel(buscar, REGIAO, 'NORMAL');
        await vi.advanceTimersByTimeAsync(30_000);

        await expect(resultado).resolves.toBeNull();
        expect(buscar).toHaveBeenCalledTimes(15);
    });

    it('segue tentando quando uma busca do painel falha', async () => {
        vi.useFakeTimers();
        const buscar = vi
            .fn<() => Promise<Painel>>()
            .mockRejectedValueOnce(new Error('rede'))
            .mockResolvedValueOnce(painelCom('OBSERVACAO'));

        const resultado = esperarMudancaDeNivel(buscar, REGIAO, 'NORMAL');
        await vi.advanceTimersByTimeAsync(4000);

        await expect(resultado).resolves.toBe('OBSERVACAO');
    });
});
