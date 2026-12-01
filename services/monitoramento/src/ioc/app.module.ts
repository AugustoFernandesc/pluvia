import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';

import { ChuvaController } from '@app/chuva/chuva.controller';
import { HealthController } from '@app/health/health.controller';
import { SimulacoesController } from '@app/simulacoes/simulacoes.controller';
import { PUBLICADOR_EVENTOS } from '@domain/evento';
import { REPOSITORIO_LEITURAS } from '@domain/leitura-chuva';
import { PROVEDOR_PREVISAO } from '@domain/previsao';
import { Ambiente } from '@infra/config/validar-ambiente';
import { ProvedorOpenMeteo } from '@infra/previsao/provedor-open-meteo';
import { RepositorioLeiturasTypeorm } from '@infra/db/repositories/leitura-chuva.repository';
import { ConexaoRabbitMQ } from '@infra/mensageria/conexao-rabbitmq';
import { PublicadorRabbitMQ } from '@infra/mensageria/publicador-rabbitmq';
import { RepublicadorAcumulados } from '@infra/mensageria/republicador-acumulados';
import { RepublicarAcumulados, SimularChuva } from '@use-cases/acumulados';
import { CACHE_PREVISAO_MS, ConsultarChuvaObservada, ConsultarPrevisao } from '@use-cases/chuva';
import { ConfigService } from '@nestjs/config';

import { GlobalModule } from './global.module';

@Module({
  imports: [GlobalModule, TerminusModule],
  controllers: [HealthController, SimulacoesController, ChuvaController],
  providers: [
    { provide: REPOSITORIO_LEITURAS, useClass: RepositorioLeiturasTypeorm },
    { provide: PUBLICADOR_EVENTOS, useClass: PublicadorRabbitMQ },
    { provide: PROVEDOR_PREVISAO, useClass: ProvedorOpenMeteo },
    {
      provide: CACHE_PREVISAO_MS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Ambiente, true>) =>
        config.get('PREVISAO_CACHE_S', { infer: true }) * 1000,
    },
    ConsultarChuvaObservada,
    ConsultarPrevisao,
    SimularChuva,
    RepublicarAcumulados,
    ConexaoRabbitMQ,
    RepublicadorAcumulados,
  ],
})
export class AppModule {}
