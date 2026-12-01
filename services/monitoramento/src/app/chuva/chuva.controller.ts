import { Controller, Get, Param, ParseUUIDPipe, UseFilters } from '@nestjs/common';

import { ProblemaFilter } from '@app/problema.filter';
import { Acumulado } from '@domain/leitura-chuva';
import { Previsao } from '@domain/previsao';
import { ConsultarChuvaObservada, ConsultarPrevisao } from '@use-cases/chuva';

@Controller()
@UseFilters(ProblemaFilter)
export class ChuvaController {
  constructor(
    private readonly observada: ConsultarChuvaObservada,
    private readonly previsao: ConsultarPrevisao,
  ) {}

  @Get('regioes/:regiaoId/chuva')
  chuvaDaRegiao(@Param('regiaoId', new ParseUUIDPipe()) regiaoId: string): Promise<Acumulado> {
    return this.observada.executar(regiaoId);
  }

  @Get('previsao')
  previsaoDoMunicipio(): Promise<Previsao> {
    return this.previsao.executar();
  }
}
