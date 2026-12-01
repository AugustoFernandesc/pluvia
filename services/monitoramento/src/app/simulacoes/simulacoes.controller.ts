import { Body, Controller, Headers, Post, UseFilters } from '@nestjs/common';

import { ProblemaFilter } from '@app/problema.filter';
import { Acumulado, validarSimulacao } from '@domain/leitura-chuva';
import { SimularChuva } from '@use-cases/acumulados';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Chuva simulada para a demonstração (docs/parte4/contrato-simulacao-chuva.md). */
@Controller('simulacoes')
@UseFilters(ProblemaFilter)
export class SimulacoesController {
  constructor(private readonly simularChuva: SimularChuva) {}

  /** `X-Request-ID` (do gateway) vira o correlationId do evento. */
  @Post('chuva')
  chuva(
    @Body() corpo: unknown,
    @Headers('x-request-id') requestId?: string,
  ): Promise<Acumulado> {
    return this.simularChuva.executar(
      validarSimulacao(corpo),
      requestId && UUID.test(requestId) ? requestId : undefined,
    );
  }
}
