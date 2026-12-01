export interface Ambiente {
  POSTGRES_HOST: string;
  POSTGRES_PORT: number;
  POSTGRES_DB: string;
  POSTGRES_USER: string;
  POSTGRES_PASSWORD: string;
  RABBITMQ_HOST: string;
  RABBITMQ_PORT: number;
  RABBITMQ_VHOST: string;
  RABBITMQ_USER: string;
  RABBITMQ_PASSWORD: string;
  PORT: number;
  PREVISAO_URL: string;
  PREVISAO_MUNICIPIO: string;
  PREVISAO_FUSO: string;
  PREVISAO_LATITUDE: number;
  PREVISAO_LONGITUDE: number;
  PREVISAO_TIMEOUT_MS: number;
  PREVISAO_CACHE_S: number;
}

const VARIAVEIS_TEXTO = [
  'POSTGRES_HOST',
  'POSTGRES_DB',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'RABBITMQ_HOST',
  'RABBITMQ_VHOST',
  'RABBITMQ_USER',
  'RABBITMQ_PASSWORD',
  'PREVISAO_URL',
  'PREVISAO_MUNICIPIO',
  'PREVISAO_FUSO',
] as const;

const VARIAVEIS_NUMERO = [
  'PREVISAO_LATITUDE',
  'PREVISAO_LONGITUDE',
  'PREVISAO_TIMEOUT_MS',
  'PREVISAO_CACHE_S',
] as const;

const VARIAVEIS_PORTA = ['POSTGRES_PORT', 'RABBITMQ_PORT', 'PORT'] as const;

const ORDEM = [
  'POSTGRES_HOST',
  'POSTGRES_PORT',
  'POSTGRES_DB',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'RABBITMQ_HOST',
  'RABBITMQ_PORT',
  'RABBITMQ_VHOST',
  'RABBITMQ_USER',
  'RABBITMQ_PASSWORD',
  'PORT',
  ...VARIAVEIS_TEXTO.slice(8),
  ...VARIAVEIS_NUMERO,
] as const;

function ehPortaValida(valor: string): boolean {
  if (!/^\d+$/.test(valor)) return false;
  const numero = Number(valor);
  return numero >= 1 && numero <= 65535;
}

export function validarAmbiente(config: Record<string, unknown>): Ambiente {
  const texto = (nome: string): string | undefined => {
    const valor = config[nome];
    return typeof valor === 'string' && valor !== '' ? valor : undefined;
  };

  const ausentes = ORDEM.filter((nome) => texto(nome) === undefined);
  if (ausentes.length > 0) {
    throw new Error(
      `Variáveis de ambiente ausentes: ${ausentes.join(', ')}`,
    );
  }

  const invalidas = VARIAVEIS_PORTA.filter(
    (nome) => !ehPortaValida(texto(nome) as string),
  );
  if (invalidas.length > 0) {
    throw new Error(
      `Variáveis de ambiente com porta inválida (esperado inteiro de 1 a 65535): ${invalidas.join(', ')}`,
    );
  }

  const naoNumericas = VARIAVEIS_NUMERO.filter(
    (nome) => !Number.isFinite(Number(texto(nome))),
  );
  if (naoNumericas.length > 0) {
    throw new Error(
      `Variáveis de ambiente que deveriam ser números: ${naoNumericas.join(', ')}`,
    );
  }

  const ambiente = {} as Record<string, string | number>;
  for (const nome of VARIAVEIS_TEXTO) ambiente[nome] = texto(nome) as string;
  for (const nome of VARIAVEIS_PORTA) ambiente[nome] = Number(texto(nome));
  for (const nome of VARIAVEIS_NUMERO) ambiente[nome] = Number(texto(nome));
  return ambiente as unknown as Ambiente;
}
