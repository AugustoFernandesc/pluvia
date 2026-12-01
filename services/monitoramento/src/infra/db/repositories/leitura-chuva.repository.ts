import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { LeituraChuva, RepositorioLeituras, SomaPorRegiao } from '@domain/leitura-chuva';

const JANELA_SQL = "interval '72 hours'";

@Injectable()
export class RepositorioLeiturasTypeorm implements RepositorioLeituras {
  constructor(@InjectDataSource() private readonly banco: DataSource) {}

  gravarESomar(leitura: LeituraChuva): Promise<number> {
    return this.banco.transaction(async (m) => {
      await m.query(
        `INSERT INTO leituras_chuva (id, regiao_id, valor_mm, origem, medida_em)
         VALUES ($1, $2, $3, $4, $5)`,
        [leitura.id, leitura.regiaoId, leitura.valorMm, leitura.origem, leitura.medidaEm],
      );
      const [{ soma }]: { soma: string }[] = await m.query(
        `SELECT SUM(valor_mm) AS soma FROM leituras_chuva
          WHERE regiao_id = $1 AND medida_em > $2::timestamptz - ${JANELA_SQL} AND medida_em <= $2`,
        [leitura.regiaoId, leitura.medidaEm],
      );
      return Number(soma);
    });
  }

  async somarRegiao(regiaoId: string, ate: Date): Promise<number> {
    const [{ soma }]: { soma: string | null }[] = await this.banco.query(
      `SELECT COALESCE(SUM(valor_mm), 0) AS soma FROM leituras_chuva
        WHERE regiao_id = $1 AND medida_em > $2::timestamptz - ${JANELA_SQL} AND medida_em <= $2`,
      [regiaoId, ate],
    );
    return Number(soma);
  }

  async somarPorRegiao(ate: Date): Promise<SomaPorRegiao[]> {
    const linhas: { regiao_id: string; soma: string }[] = await this.banco.query(
      `SELECT regiao_id, SUM(valor_mm) AS soma FROM leituras_chuva
        WHERE medida_em > $1::timestamptz - ${JANELA_SQL} AND medida_em <= $1
        GROUP BY regiao_id
        ORDER BY regiao_id`,
      [ate],
    );
    return linhas.map((l) => ({ regiaoId: l.regiao_id, valorMm: Number(l.soma) }));
  }
}
