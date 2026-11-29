import type { Painel } from './api';

const INTERVALO_MS = 2000;
/** O limite de defasagem do modelo de leitura (07-cqrs.md). */
const LIMITE_MS = 30_000;

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Busca o painel a cada 2 s, por até 30 s, até o nível da região ficar diferente de
 * `nivelAntes`. Devolve o nível novo, ou null se não mudou dentro do limite. Uma busca
 * que falha não interrompe: a próxima tenta de novo.
 */
export async function esperarMudancaDeNivel(
    buscar: () => Promise<Painel>,
    regiaoId: string,
    nivelAntes: string
): Promise<string | null> {
    for (let decorrido = INTERVALO_MS; decorrido <= LIMITE_MS; decorrido += INTERVALO_MS) {
        await esperar(INTERVALO_MS);
        try {
            const painel = await buscar();
            const nivel = painel.regioes.find((r) => r.regiaoId === regiaoId)?.nivelAtencao;
            if (nivel && nivel !== nivelAntes) return nivel;
        } catch {
            // A próxima volta tenta de novo.
        }
    }
    return null;
}
