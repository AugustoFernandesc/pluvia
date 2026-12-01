import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere } from 'typeorm';

import {
  FiltroSinalizacoes,
  NIVEIS_POR_GRAVIDADE,
  NivelAtencao,
  Pagina,
  RepositorioAvaliacoes,
  RepositorioSinalizacoes,
  ResultadoDaAvaliacao,
  ResultadoDaMudanca,
  Sinalizacao,
} from '@domain/sinalizacao';
import { BANCO_ESCRITA } from '@infra/db/conn/data-source';

import { SinalizacaoSchema } from './sinalizacao.schema';

@Injectable()
export class RepositorioSinalizacoesTypeorm implements RepositorioSinalizacoes, RepositorioAvaliacoes {
  constructor(@InjectDataSource(BANCO_ESCRITA) private readonly escrita: DataSource) {}

  async listar(filtro: FiltroSinalizacoes): Promise<Pagina<Sinalizacao>> {
    const where: FindOptionsWhere<Sinalizacao> = {};
    if (filtro.estado) where.estado = filtro.estado;
    if (filtro.regiaoId) where.regiaoId = filtro.regiaoId;
    if (filtro.origem) where.origem = filtro.origem;

    const [itens, total] = await this.escrita.getRepository(SinalizacaoSchema).findAndCount({
      where,
      order: { emitidaEm: 'DESC' },
      skip: (filtro.pagina - 1) * filtro.tamanho,
      take: filtro.tamanho,
    });
    return { itens, pagina: filtro.pagina, tamanho: filtro.tamanho, total };
  }

  obter(id: string): Promise<Sinalizacao | null> {
    return this.escrita.getRepository(SinalizacaoSchema).findOneBy({ id });
  }

  alterar(
    id: string,
    mudanca: (atual: Sinalizacao) => ResultadoDaMudanca,
  ): Promise<Sinalizacao | null> {
    // Uma transação só: se o INSERT na outbox falhar, a mudança de estado
    // também é desfeita, e vice-versa. Isso evita o dual write.
    return this.escrita.transaction(async (m) => {
      const atual = await m.getRepository(SinalizacaoSchema).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!atual) return null;

      const { sinalizacao, eventos } = mudanca(atual);
      await m.getRepository(SinalizacaoSchema).save(sinalizacao);
      for (const evento of eventos) {
        await m.query(
          'INSERT INTO outbox (id, routing_key, payload) VALUES ($1, $2, $3)',
          [evento.envelope.id, evento.routingKey, JSON.stringify(evento.envelope)],
        );
      }
      return sinalizacao;
    });
  }

  registrarAvaliacao(
    evento: { id: string; tipo: string },
    regiaoId: string,
    decidir: (nivelAtual: NivelAtencao) => ResultadoDaMudanca | null,
  ): Promise<{ resultado: ResultadoDaAvaliacao; sinalizacao?: Sinalizacao }> {
    return this.escrita.transaction(async (m) => {
      const novos: unknown[] = await m.query(
        `INSERT INTO mensagens_processadas (id, tipo) VALUES ($1, $2)
         ON CONFLICT (id) DO NOTHING RETURNING id`,
        [evento.id, evento.tipo],
      );
      if (novos.length === 0) return { resultado: 'repetido' as const };

      // Dois acumulados da mesma região ao mesmo tempo esperam um pelo outro,
      // para não emitirem duas sinalizações pelo mesmo motivo.
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [regiaoId]);
      const niveis: { nivel_atencao: NivelAtencao }[] = await m.query(
        `SELECT DISTINCT nivel_atencao FROM sinalizacoes
          WHERE regiao_id = $1 AND estado = 'ABERTA'`,
        [regiaoId],
      );
      const nivelDasAbertas =
        NIVEIS_POR_GRAVIDADE.find((n) => niveis.some((l) => l.nivel_atencao === n)) ?? 'NORMAL';

      const mudanca = decidir(nivelDasAbertas);
      if (!mudanca) return { resultado: 'sem-mudanca' as const };

      await m.getRepository(SinalizacaoSchema).insert(mudanca.sinalizacao);
      for (const e of mudanca.eventos) {
        await m.query(
          'INSERT INTO outbox (id, routing_key, payload) VALUES ($1, $2, $3)',
          [e.envelope.id, e.routingKey, JSON.stringify(e.envelope)],
        );
      }
      return { resultado: 'emitida' as const, sinalizacao: mudanca.sinalizacao };
    });
  }
}
