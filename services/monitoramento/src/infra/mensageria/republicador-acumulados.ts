import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { RepublicarAcumulados } from '@use-cases/acumulados';

export const INTERVALO_REPUBLICACAO_MS = 60_000;

/**
 * Republica o acumulado corrente de cada região a cada minuto (05-dados.md).
 * É o que substitui a outbox no Monitoramento: uma publicação perdida é
 * corrigida no ciclo seguinte.
 */
@Injectable()
export class RepublicadorAcumulados implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RepublicadorAcumulados.name);
  private timer?: NodeJS.Timeout;
  private ciclo?: Promise<number>;
  private ultimoErro?: string;

  constructor(private readonly republicarAcumulados: RepublicarAcumulados) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.republicar(), INTERVALO_REPUBLICACAO_MS);
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.ciclo?.catch(() => undefined);
  }

  /** Um ciclo. Devolve quantos eventos publicou; em erro, loga e devolve 0. */
  republicar(): Promise<number> {
    if (this.ciclo) return this.ciclo;
    this.ciclo = this.republicarAcumulados
      .executar()
      .then((publicados) => {
        this.ultimoErro = undefined;
        return publicados;
      })
      .catch((erro: unknown) => {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        // Só loga quando o erro muda, para não repetir a mesma linha a cada minuto.
        if (mensagem !== this.ultimoErro) {
          this.logger.warn(`Republicação falhou, nova tentativa em 1 min: ${mensagem}`);
          this.ultimoErro = mensagem;
        }
        return 0;
      })
      .finally(() => {
        this.ciclo = undefined;
      });
    return this.ciclo;
  }
}
