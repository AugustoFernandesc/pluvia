import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Idempotência do avaliador: o id de cada envelope já avaliado. Fica no banco
 * de escrita para ser gravado na mesma transação da sinalização e da outbox.
 */
export class CriaMensagensProcessadasEscrita1764200000000 implements MigrationInterface {
  name = 'CriaMensagensProcessadasEscrita1764200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE mensagens_processadas (
        id             uuid PRIMARY KEY,
        tipo           text NOT NULL,
        processada_em  timestamptz NOT NULL DEFAULT now()
      )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE mensagens_processadas');
  }
}
