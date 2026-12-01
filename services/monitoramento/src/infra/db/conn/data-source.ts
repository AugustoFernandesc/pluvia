import { DataSourceOptions } from 'typeorm';

import { Ambiente } from '@infra/config/validar-ambiente';
import { CriaLeiturasChuva1764200000000 } from '@infra/db/migrations/1764200000000-CriaLeiturasChuva';

export function criarOpcoesDoBanco(
  ambiente: Pick<
    Ambiente,
    | 'POSTGRES_HOST'
    | 'POSTGRES_PORT'
    | 'POSTGRES_DB'
    | 'POSTGRES_USER'
    | 'POSTGRES_PASSWORD'
  >,
): DataSourceOptions {
  return {
    type: 'postgres',
    host: ambiente.POSTGRES_HOST,
    port: ambiente.POSTGRES_PORT,
    database: ambiente.POSTGRES_DB,
    username: ambiente.POSTGRES_USER,
    password: ambiente.POSTGRES_PASSWORD,
    synchronize: false,
    // O repositório usa SQL direto, sem entidades. As migrations vão em lista
    // explícita para valerem também nos testes, que rodam o .ts sem compilar.
    entities: [],
    migrations: [CriaLeiturasChuva1764200000000],
    migrationsRun: true,
  };
}
