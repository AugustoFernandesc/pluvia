import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Leituras de chuva como hypertable do TimescaleDB (05-dados.md), particionada
 * por `medida_em`. A chave primária inclui `medida_em` porque o TimescaleDB
 * exige a coluna de partição em toda chave única.
 */
export class CriaLeiturasChuva1764200000000 implements MigrationInterface {
  name = 'CriaLeiturasChuva1764200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS timescaledb');
    await queryRunner.query(`
      CREATE TABLE leituras_chuva (
        id         uuid          NOT NULL,
        regiao_id  uuid          NOT NULL,
        valor_mm   numeric(6, 2) NOT NULL CHECK (valor_mm > 0),
        origem     text          NOT NULL,
        medida_em  timestamptz   NOT NULL,
        PRIMARY KEY (id, medida_em)
      )`);
    await queryRunner.query("SELECT create_hypertable('leituras_chuva', 'medida_em')");
    // O acumulado soma uma região numa janela de tempo.
    await queryRunner.query(
      'CREATE INDEX leituras_chuva_por_regiao ON leituras_chuva (regiao_id, medida_em DESC)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE leituras_chuva');
  }
}
