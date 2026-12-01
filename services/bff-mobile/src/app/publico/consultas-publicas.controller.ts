import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';

import { Publico } from '@app/auth/publico.decorator';
import { ClienteServicosService, jsonInterno } from '@app/integracao/cliente-servicos.service';
import { enviarRespostaInterna, problemaInterno } from '@app/integracao/responder-interno';

interface RespostaAnalise {
  resposta: string;
  origem: string;
  trechos?: { titulo: string }[];
  ferramentas?: string[];
}

const FERRAMENTAS: Record<string, string> = {
  consultar_previsao_chuva: 'Previsão do tempo',
  consultar_situacao_regioes: 'Situação atual das regiões',
};

/**
 * Community assistant: same RAG and tools as the web panel, but the app gets only
 * the answer and the names of the sources, never similarity scores or latency.
 */
@Controller('publico/consultas')
export class ConsultasPublicasController {
  constructor(private readonly servicos: ClienteServicosService) {}

  @Post()
  @Publico()
  async perguntar(
    @Body() corpo: { pergunta?: unknown } | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<Response> {
    const pergunta = typeof corpo?.pergunta === 'string' ? corpo.pergunta.trim() : '';
    if (pergunta.length < 5 || pergunta.length > 300) {
      return problemaInterno(response, 400, 'Pergunta inválida', 'A pergunta deve ter entre 5 e 300 caracteres.', request.path);
    }
    const upstream = await this.servicos.requisitar('ANALISE', 'v1/consultas', request, false, {
      metodo: 'POST',
      corpo: { pergunta },
    });
    if (upstream.status < 200 || upstream.status >= 300) {
      return enviarRespostaInterna(response, upstream, request.header('x-request-id'));
    }
    const analise = jsonInterno<RespostaAnalise>(upstream);
    if (!analise) {
      return problemaInterno(response, 502, 'Resposta inválida', 'O assistente devolveu uma resposta ilegível.', request.path);
    }
    const fontes = [
      ...new Set([
        ...(analise.trechos ?? []).map((t) => t.titulo),
        ...(analise.ferramentas ?? []).map((f) => FERRAMENTAS[f] ?? f),
      ]),
    ];
    return response.status(200).json({
      resposta: analise.resposta,
      fontes,
      modoReduzido: analise.origem === 'FALLBACK',
    });
  }
}
