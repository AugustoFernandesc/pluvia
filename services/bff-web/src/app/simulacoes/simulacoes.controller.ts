import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';

import { Perfis } from '@app/auth/perfis.decorator';
import { ClienteServicosService } from '@app/integracao/cliente-servicos.service';
import { enviarRespostaInterna } from '@app/integracao/responder-interno';

/**
 * Chuva simulada para a demonstração (docs/parte4/contrato-simulacao-chuva.md).
 * O corpo vai como veio: quem valida é o Monitoramento, e o 400 dele volta
 * sem alteração, assim como o 201 com o acumulado.
 */
@Controller('simulacoes')
export class SimulacoesController {
  constructor(private readonly servicos: ClienteServicosService) {}

  @Post('chuva')
  @Perfis('GESTOR', 'TECNICO')
  async chuva(@Body() body: unknown, @Req() request: Request, @Res() response: Response): Promise<Response> {
    const upstream = await this.servicos.requisitar('MONITORAMENTO', 'v1/simulacoes/chuva', request, {
      metodo: 'POST',
      corpo: body,
      preservarQuery: false,
    });
    return enviarRespostaInterna(response, upstream, upstream.body, request.header('x-request-id'));
  }
}
