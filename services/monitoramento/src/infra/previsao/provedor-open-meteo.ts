import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrevisaoDoProvedor, PrevisaoIndisponivel, ProvedorPrevisao } from '@domain/previsao';
import { Ambiente } from '@infra/config/validar-ambiente';

interface RespostaOpenMeteo {
  daily?: {
    time?: string[];
    precipitation_sum?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
  };
}

/** Previsão diária do Open-Meteo (gratuito, sem chave) para o ponto configurado do município. */
@Injectable()
export class ProvedorOpenMeteo implements ProvedorPrevisao {
  constructor(private readonly config: ConfigService<Ambiente, true>) {}

  async consultar(dias: number): Promise<PrevisaoDoProvedor> {
    const url = new URL(this.config.get('PREVISAO_URL', { infer: true }));
    url.searchParams.set('latitude', String(this.config.get('PREVISAO_LATITUDE', { infer: true })));
    url.searchParams.set('longitude', String(this.config.get('PREVISAO_LONGITUDE', { infer: true })));
    url.searchParams.set('daily', 'precipitation_sum,precipitation_probability_max');
    url.searchParams.set('timezone', this.config.get('PREVISAO_FUSO', { infer: true }));
    url.searchParams.set('forecast_days', String(dias));

    let corpo: RespostaOpenMeteo;
    try {
      const resposta = await fetch(url, {
        signal: AbortSignal.timeout(this.config.get('PREVISAO_TIMEOUT_MS', { infer: true })),
      });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      corpo = (await resposta.json()) as RespostaOpenMeteo;
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : String(erro);
      throw new PrevisaoIndisponivel(`Provedor de previsão não respondeu: ${motivo}`);
    }

    const datas = corpo.daily?.time ?? [];
    const chuva = corpo.daily?.precipitation_sum ?? [];
    const probabilidade = corpo.daily?.precipitation_probability_max ?? [];
    if (datas.length === 0) throw new PrevisaoIndisponivel('Provedor de previsão respondeu sem dias.');

    return {
      municipio: this.config.get('PREVISAO_MUNICIPIO', { infer: true }),
      fonte: 'Open-Meteo',
      dias: datas.map((data, i) => ({
        data,
        chuvaMm: chuva[i] ?? 0,
        probabilidadePct: probabilidade[i] ?? null,
      })),
    };
  }
}
