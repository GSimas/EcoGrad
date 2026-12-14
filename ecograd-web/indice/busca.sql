-- Busca da apresentação servida pelo índice (ADR 006). Aplicar depois de schema.sql.
--
-- Idempotente de propósito: num índice que já existe, aplicar só este arquivo
-- cria o que falta sem tocar no resto, e reaplicar não muda nada.
--
-- A busca da tela inicial procura em um catálogo de nomes do acervo inteiro
-- (`busca-*.json.gz`, ~5 MB). Numa visita nova, a primeira sugestão esperava o
-- catálogo chegar: 6 s em 4G típico, quase 30 s em 4G lento. Aqui o banco
-- responde a mesma consulta enquanto o catálogo ainda está chegando.
--
-- **É o espelho do catálogo publicado, não uma busca nova.** `busca_item` tem os
-- itens na numeração do catálogo inteiro (`partesBusca`, em scripts/busca-index.mjs:
-- nomes, depois títulos), com a chave já normalizada por `chaveBusca` — o mesmo
-- código do navegador. O cliente manda os termos já normalizados por
-- `termosBusca`. A ordem (`busca_nivel`) reproduz `nivelBusca` (src/lib/utils.ts),
-- e o teste tests/busca-sql.test.ts compara as duas listas, consulta a consulta.
--
-- **O carimbo é do próprio espelho.** `busca_meta` é gravada na mesma carga que
-- as tabelas, com os hashes das bases e dos lotes de que o catálogo saiu. Uma
-- carga que não conhece estas tabelas deixa o espelho e o carimbo antigos
-- juntos, e o cliente recusa; espelho nunca carregado não tem carimbo.
create table if not exists busca_colecao (
  posicao int primary key check (posicao >= 0),
  nome text not null,
  catalogo text not null check (catalogo in ('ppg', 'tcc'))
);

create table if not exists busca_item (
  posicao int primary key check (posicao >= 0),
  nome text not null,
  tipo text not null check (tipo in ('Documento', 'Autor', 'Orientador', 'Co-orientador', 'Palavra-chave', 'Macrotema')),
  registros int not null,
  -- Posições em `busca_colecao`, da coleção com mais registros do item para a com menos.
  colecoes int[] not null,
  -- `chaveBusca(nome)`: sem acento, minúsculas. Só `like`, nunca normalizada aqui.
  chave text not null,
  -- `palavrasBusca(chave)` e `compactaBusca(chave)` (src/lib/utils.ts): as formas
  -- da chave que dão o nível sem recalcular nada por linha.
  palavras text not null,
  -- Pode ficar vazia (nome só de vírgulas), e a carga por HTTPS grava vazio como NULL:
  -- os dois comparam diferente de qualquer frase, como o texto vazio no navegador.
  compacta text
);
create index if not exists busca_item_chave_idx on busca_item using gin (chave gin_trgm_ops);

create table if not exists busca_meta (
  id boolean primary key default true check (id),
  sha256_pos text not null,
  sha256_tcc text not null,
  sha256_lotes text not null,
  itens int not null
);

alter table busca_colecao enable row level security;
alter table busca_item enable row level security;
alter table busca_meta enable row level security;
drop policy if exists leitura_publica on busca_colecao;
drop policy if exists leitura_publica on busca_item;
drop policy if exists leitura_publica on busca_meta;
create policy leitura_publica on busca_colecao for select to anon, authenticated using (true);
create policy leitura_publica on busca_item for select to anon, authenticated using (true);
create policy leitura_publica on busca_meta for select to anon, authenticated using (true);

comment on table busca_item is 'Espelho do catálogo de busca publicado (busca-*.json.gz), na numeração do catálogo inteiro. Derivado: npm run indice:busca.';
comment on table busca_meta is 'Carimbo do espelho da busca: hashes das bases e dos lotes de que ele saiu, gravados na mesma carga.';

-- Os conjuntos do JavaScript, escritos por extenso. `\s` do JS é o espaço
-- Unicode (categoria Zs) mais tab, quebras, VT, FF e BOM; o separador de palavra
-- (`SEPARADOR_PALAVRA`, em src/lib/utils.ts) é `\s` mais `,.;:()/-`; a frase
-- compacta de `nivelBusca` junta as sequências de `\s`, `,` e `;`. O
-- `[[:space:]]` do Postgres depende do locale e não é o mesmo conjunto.
create or replace function busca_espacos()
returns text language sql immutable parallel safe
as $$ select E' \t\n\x0b\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'::text $$;

-- `termos`: o resultado de `termosBusca` no cliente, já sem acento e minúsculo.
-- Todos os termos precisam estar na chave, em qualquer ordem, como em
-- `casarNoAcervo`; a ordem é a de `ordenarAchados`: nível, mais registros, posição.
--
-- O nível é o de `nivelBusca`, sem cálculo por linha além de comparar texto (um
-- prefixo comum casa dezenas de milhares de itens):
--   0 frase igual ao texto; 1 todos os termos como palavras inteiras; 2 texto
--   começa com a frase; 3 todos os termos em início de palavra; 4 em qualquer trecho.
-- Os níveis 0 a 3 exigem todos os termos em início de palavra, e é esse teste que
-- separa o 4. Início e fim de palavra são `like` sobre `palavras`, a chave com
-- cada separador trocado por espaço, caractere a caractere: para um termo sem
-- separador dentro, casar ali é casar na chave. O termo que tem separador (`c.`,
-- `são-paulo`) vai por expressão regular sobre a chave. A frase é `compacta`.
--
-- Um `like` literal por termo, montado aqui: com o padrão à vista, o planejador
-- usa o índice de trigramas. Por isso também a exigência de um termo de 3 letras
-- ou mais — abaixo disso nenhum trigrama ajuda e a consulta varreria a tabela
-- inteira; o navegador espera o catálogo local para essas.
create or replace function busca_no_acervo(termos text[], limite int default 50)
returns json
language plpgsql stable
set search_path = public
as $$
declare
  n int := least(greatest(coalesce(limite, 50), 1), 200);
  separadores constant text := busca_espacos() || ',.;:()/-';
  -- Classe de expressão regular com os mesmos separadores; `-` no fim, literal.
  classe constant text := '[' || busca_espacos() || ',.;:()/-]';
  t text;
  e text;
  r text;
  casa text[] := '{}';
  inicio text[] := '{}';
  inteira text[] := '{}';
  frase text := array_to_string(termos, ' ');
  resposta json;
begin
  if coalesce(cardinality(termos), 0) = 0 or cardinality(termos) > 12
     or exists (select 1 from unnest(termos) x where x is null or length(x) = 0 or length(x) > 200) then
    raise exception 'termos inválidos' using errcode = '22023';
  end if;
  if not exists (select 1 from unnest(termos) x where length(x) >= 3) then
    raise exception 'termos curtos demais: nenhum com 3 letras ou mais' using errcode = '22023';
  end if;
  foreach t in array termos loop
    -- `like` trata `\`, `%` e `_`; o resto do termo é literal.
    e := replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_');
    casa := casa || format('i.chave like %L', '%' || e || '%');
    if translate(t, separadores, '') = t then
      inicio := inicio || format('i.palavras like %L', '% ' || e || '%');
      inteira := inteira || format('i.palavras like %L', '% ' || e || ' %');
    else
      r := regexp_replace(t, '([\\^$.|?*+()\[\]{}])', '\\\1', 'g');
      inicio := inicio || format('i.chave ~ %L', '(^|' || classe || ')' || r);
      inteira := inteira || format('i.chave ~ %L', '(^|' || classe || ')' || r || '($|' || classe || ')');
    end if;
  end loop;

  execute format($q$
    with nivelados as (
      select i.posicao, i.nome, i.tipo, i.registros, i.colecoes,
        case
          when not (%2$s) then 4
          when i.compacta = %4$L then 0
          when %3$s then 1
          when i.compacta like %5$L then 2
          else 3
        end as nivel
      from busca_item i
      where %1$s
    ),
    topo as materialized (
      select * from nivelados order by nivel, registros desc, posicao limit $1
    )
    select json_build_object(
      'sha256_pos', m.sha256_pos,
      'sha256_tcc', m.sha256_tcc,
      'sha256_lotes', m.sha256_lotes,
      'itens', coalesce((
        select json_agg(json_build_array(t.nome, t.tipo, t.registros, t.colecoes) order by t.nivel, t.registros desc, t.posicao)
        from topo t
      ), '[]'::json),
      'colecoes', coalesce((
        select json_agg(json_build_array(c.posicao, c.nome, c.catalogo) order by c.posicao)
        from busca_colecao c
        where c.posicao in (select unnest(t.colecoes) from topo t)
      ), '[]'::json)
    )
    from (select 1) as um left join busca_meta m on true
  $q$,
    array_to_string(casa, ' and '), array_to_string(inicio, ' and '), array_to_string(inteira, ' and '),
    frase,
    replace(replace(replace(frase, '\', '\\'), '%', '\%'), '_', '\_') || '%'
  ) into resposta using n;
  return resposta;
end;
$$;

-- Versão anterior deste arquivo, que calculava o nível linha a linha.
drop function if exists busca_nivel(text, text[]);

grant execute on function busca_espacos() to anon, authenticated;
grant execute on function busca_no_acervo(text[], int) to anon, authenticated;
