import { MigrationInterface, QueryRunner } from 'typeorm';

export class RegistraConclusao1764300000000 implements MigrationInterface {
  name = 'RegistraConclusao1764300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE acoes ADD COLUMN resultado text NULL, ADD COLUMN observacoes text NULL;
      CREATE INDEX acoes_equipe_data ON acoes (equipe_id, data);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX acoes_equipe_data;
      ALTER TABLE acoes DROP COLUMN resultado, DROP COLUMN observacoes;
    `);
  }
}
