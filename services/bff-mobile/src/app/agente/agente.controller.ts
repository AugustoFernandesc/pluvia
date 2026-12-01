import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';

import { PrincipalJwt } from '@app/auth/jwt-verifier.service';
import { Perfis } from '@app/auth/perfis.decorator';
import { ClienteServicosService, jsonInterno, RespostaInterna } from '@app/integracao/cliente-servicos.service';
import { enviarRespostaInterna, problemaInterno } from '@app/integracao/responder-interno';
import { AcaoOperacoes, ESTADOS_DO_AGENTE, periodo, resumirAcao } from './acao-resumida';

type RequestComAgente = Request & { user: PrincipalJwt };

const ok = (r: RespostaInterna) => r.status >= 200 && r.status < 300;

/** Field agent flows: the actions of the agent's own team, and the start/finish transitions. */
@Controller()
@Perfis('AGENTE')
export class AgenteController {
  constructor(private readonly servicos: ClienteServicosService) {}

  @Get('minhas-acoes')
  async listar(
    @Query('periodo') periodoPedido: string | undefined,
    @Req() request: RequestComAgente,
    @Res() response: Response,
  ): Promise<Response> {
    const equipeId = request.user.equipeId;
    if (!equipeId) return this.semEquipe(request, response);
    if (periodoPedido !== undefined && periodoPedido !== 'HOJE' && periodoPedido !== 'SEMANA') {
      return problemaInterno(response, 400, 'Período inválido', 'periodo deve ser HOJE ou SEMANA.', request.path);
    }
    const { dataDe, dataAte } = periodo((periodoPedido as 'HOJE' | 'SEMANA' | undefined) ?? 'HOJE');
    const caminho = `v1/acoes?equipeId=${equipeId}&dataDe=${dataDe}&dataAte=${dataAte}&tamanho=100`;
    const [acoes, regioes] = await Promise.all([
      this.servicos.requisitar('OPERACOES', caminho, request),
      this.servicos.requisitar('TERRITORIO', 'v1/regioes?tamanho=100', request),
    ]);
    if (!ok(acoes)) return enviarRespostaInterna(response, acoes, request.header('x-request-id'));
    const nomes = new Map(
      (jsonInterno<{ itens?: { id: string; nome: string }[] }>(regioes)?.itens ?? []).map((r) => [r.id, r.nome]),
    );
    const itens = (jsonInterno<{ itens: AcaoOperacoes[] }>(acoes)?.itens ?? [])
      .filter((a) => ESTADOS_DO_AGENTE.includes(a.estado))
      .sort((a, b) => a.data.localeCompare(b.data) || a.turno.localeCompare(b.turno))
      .map((a) => resumirAcao(a, nomes.get(a.regiaoId) ?? null));
    return response.status(200).json(itens);
  }

  @Get('acoes/:acaoId')
  async obter(
    @Param('acaoId', new ParseUUIDPipe()) acaoId: string,
    @Req() request: RequestComAgente,
    @Res() response: Response,
  ): Promise<Response> {
    return this.daEquipe(acaoId, request, response, async (acao) =>
      response.status(200).type('application/hal+json').send(resumirAcao(acao, await this.nomeRegiao(acao, request))),
    );
  }

  @Post('acoes/:acaoId/inicio')
  async iniciar(
    @Param('acaoId', new ParseUUIDPipe()) acaoId: string,
    @Req() request: RequestComAgente,
    @Res() response: Response,
  ): Promise<Response> {
    return this.daEquipe(acaoId, request, response, () =>
      this.transicao(`v1/acoes/${acaoId}/inicio`, undefined, request, response),
    );
  }

  @Post('acoes/:acaoId/conclusao')
  async concluir(
    @Param('acaoId', new ParseUUIDPipe()) acaoId: string,
    @Body() corpo: { resultado?: unknown } | undefined,
    @Req() request: RequestComAgente,
    @Res() response: Response,
  ): Promise<Response> {
    const resultado = typeof corpo?.resultado === 'string' ? corpo.resultado.trim() : '';
    if (resultado.length < 10) {
      return problemaInterno(
        response, 400, 'Resultado obrigatório', 'Conte o que foi feito em pelo menos 10 caracteres.', request.path,
      );
    }
    return this.daEquipe(acaoId, request, response, () =>
      this.transicao(`v1/acoes/${acaoId}/conclusao`, { resultado }, request, response),
    );
  }

  /** Loads the action and only continues if it belongs to the agent's team (403 otherwise). */
  private async daEquipe(
    acaoId: string,
    request: RequestComAgente,
    response: Response,
    continuar: (acao: AcaoOperacoes) => Promise<Response>,
  ): Promise<Response> {
    if (!request.user.equipeId) return this.semEquipe(request, response);
    const upstream = await this.servicos.requisitar('OPERACOES', `v1/acoes/${acaoId}`, request);
    if (!ok(upstream)) return enviarRespostaInterna(response, upstream, request.header('x-request-id'));
    const acao = jsonInterno<AcaoOperacoes>(upstream);
    if (!acao) return problemaInterno(response, 502, 'Resposta inválida', 'Operações devolveu uma ação ilegível.', request.path);
    if (acao.equipeId !== request.user.equipeId) {
      return problemaInterno(response, 403, 'Ação de outra equipe', 'Esta ação não está atribuída à sua equipe.', request.path);
    }
    return continuar(acao);
  }

  private async transicao(
    caminho: string,
    corpo: unknown,
    request: RequestComAgente,
    response: Response,
  ): Promise<Response> {
    const upstream = await this.servicos.requisitar('OPERACOES', caminho, request, false, { metodo: 'POST', corpo });
    if (!ok(upstream)) return enviarRespostaInterna(response, upstream, request.header('x-request-id'));
    const acao = jsonInterno<AcaoOperacoes>(upstream)!;
    return response.status(200).type('application/hal+json').send(resumirAcao(acao, await this.nomeRegiao(acao, request)));
  }

  private async nomeRegiao(acao: AcaoOperacoes, request: Request): Promise<string | null> {
    const regiao = await this.servicos.requisitar('TERRITORIO', `v1/regioes/${acao.regiaoId}`, request);
    return ok(regiao) ? (jsonInterno<{ nome?: string }>(regiao)?.nome ?? null) : null;
  }

  private semEquipe(request: Request, response: Response): Response {
    return problemaInterno(
      response, 403, 'Agente sem equipe', 'O usuário não está vinculado a uma equipe de campo.', request.path,
    );
  }
}
