import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';

import { HealthController } from '@app/health/health.controller';
import { SimulacoesController } from '@app/simulacoes/simulacoes.controller';
import { PUBLICADOR_EVENTOS } from '@domain/evento';
import { REPOSITORIO_LEITURAS } from '@domain/leitura-chuva';
import { RepositorioLeiturasTypeorm } from '@infra/db/repositories/leitura-chuva.repository';
import { ConexaoRabbitMQ } from '@infra/mensageria/conexao-rabbitmq';
import { PublicadorRabbitMQ } from '@infra/mensageria/publicador-rabbitmq';
import { RepublicadorAcumulados } from '@infra/mensageria/republicador-acumulados';
import { RepublicarAcumulados, SimularChuva } from '@use-cases/acumulados';

import { GlobalModule } from './global.module';

@Module({
  imports: [GlobalModule, TerminusModule],
  controllers: [HealthController, SimulacoesController],
  providers: [
    { provide: REPOSITORIO_LEITURAS, useClass: RepositorioLeiturasTypeorm },
    { provide: PUBLICADOR_EVENTOS, useClass: PublicadorRabbitMQ },
    SimularChuva,
    RepublicarAcumulados,
    ConexaoRabbitMQ,
    RepublicadorAcumulados,
  ],
})
export class AppModule {}
