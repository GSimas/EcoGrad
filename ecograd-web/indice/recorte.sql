-- Recorte servido pelo índice (ADR 005). Aplicar depois de schema.sql.
--
-- Idempotente de propósito: num índice que já existe, aplicar só este arquivo
-- cria o que falta sem tocar no resto, e reaplicar não muda nada.
--
-- A busca da apresentação escolhe um item (pessoa, palavra-chave, macrotema,
-- documento) e a análise é dos registros dele (ADR 002). Sem isto, o navegador
-- baixa as coleções inteiras em que o item aparece, até 8, e recorta em memória:
-- item espalhado fica incompleto ou caro. Aqui o banco devolve só os registros
-- do item, e as coleções escolhidas inteiras continuam vindo da CDN.
--
-- `registro_publicado` é o espelho dos fragmentos `colecao-*.json.gz`: o registro
-- como foi publicado, sem deduplicar nem unificar, endereçado por (catálogo,
-- posição). `registro_publicado_chave` guarda as chaves do recorte já
-- normalizadas pelo código do app (`chavesDoDocumento`, em src/lib/recorte.ts):
-- o banco só compara igualdade, e não existe uma segunda regra de normalização
-- para divergir da primeira. Ambas saem de `npm run indice:recorte`.
create table if not exists registro_publicado (
  catalogo text not null check (catalogo in ('ppg', 'tcc')),
  posicao int not null check (posicao >= 0),
  -- `json`, não `jsonb`: o registro só é devolvido, nunca consultado por dentro,
  -- e o texto sai do jeito que entrou, sem custo de conversão na resposta.
  doc json not null,
  primary key (catalogo, posicao)
);

create table if not exists registro_publicado_chave (
  campo text not null check (campo in ('titulo', 'autor', 'orientador', 'coorientador', 'palavra', 'macrotema')),
  chave text not null,
  catalogo text not null,
  posicao int not null
);
create index if not exists registro_publicado_chave_idx on registro_publicado_chave (campo, chave);

alter table registro_publicado enable row level security;
alter table registro_publicado_chave enable row level security;
drop policy if exists leitura_publica on registro_publicado;
drop policy if exists leitura_publica on registro_publicado_chave;
create policy leitura_publica on registro_publicado for select to anon, authenticated using (true);
create policy leitura_publica on registro_publicado_chave for select to anon, authenticated using (true);

comment on table registro_publicado is 'Cada registro como está no fragmento de coleção publicado, por (catálogo, posição na base após os lotes). Derivado: npm run indice:recorte.';
comment on table registro_publicado_chave is 'Chaves do recorte por item, normalizadas por chavesDoDocumento (src/lib/recorte.ts). Só igualdade: a normalização é a do app.';

-- `alvos`: { "autor": ["silva, ana"], "palavra": [...] }, com as chaves já
-- normalizadas pelo cliente com a mesma função. Itens somam (união), como no
-- recorte local.
--
-- **O carimbo vem junto.** Os hashes de `indice_meta` saem na mesma resposta,
-- e não numa chamada anterior: entre duas chamadas uma recarga do índice podia
-- trocar a base, e o cliente aceitaria registros de uma versão conferida contra
-- outra. O cliente compara com o `manifest.json` e recusa se não bater.
--
-- **Acima do teto, nenhum registro.** Devolver os primeiros `teto` seria entregar
-- um recorte truncado com cara de inteiro. Com `total > teto` a lista volta vazia
-- e o cliente cai no caminho das coleções, que já sabe perguntar ao usuário.
create or replace function registros_do_recorte(alvos jsonb, teto int default 5000)
returns json
language sql stable
set search_path = public
as $$
  with limite as materialized (
    select least(greatest(coalesce(teto, 5000), 1), 20000) as t
  ),
  pedidos as materialized (
    select distinct c.campo, v.chave
    from jsonb_each(case when jsonb_typeof(alvos) = 'object' then alvos else '{}'::jsonb end) as c(campo, valor)
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(c.valor) = 'array' then c.valor else '[]'::jsonb end) as v(chave)
    where c.campo in ('titulo', 'autor', 'orientador', 'coorientador', 'palavra', 'macrotema')
      and length(v.chave) between 1 and 500
    limit 2000
  ),
  achados as materialized (
    select distinct k.catalogo, k.posicao
    from pedidos p join registro_publicado_chave k on k.campo = p.campo and k.chave = p.chave
  ),
  total as materialized (select count(*) as n from achados)
  select json_build_object(
    'sha256_pos', m.sha256_pos,
    'sha256_tcc', m.sha256_tcc,
    'sha256_lotes', m.sha256_lotes,
    'total', (select n from total),
    'teto', (select t from limite),
    'registros', case
      when (select n from total) > (select t from limite) then '[]'::json
      else coalesce((
        select json_agg(json_build_object('c', a.catalogo, 'p', a.posicao, 'r', r.doc) order by a.catalogo, a.posicao)
        from achados a join registro_publicado r on r.catalogo = a.catalogo and r.posicao = a.posicao
      ), '[]'::json)
    end
  )
  from (select 1) as um left join indice_meta m on true;
$$;

grant execute on function registros_do_recorte(jsonb, int) to anon, authenticated;
