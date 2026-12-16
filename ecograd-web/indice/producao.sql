-- Produção intelectual declarada à CAPES (ADR 007, etapa 3). Aplicar depois de schema.sql.
--
-- Idempotente de propósito: num índice que já existe, aplicar só este arquivo
-- cria o que falta sem tocar no resto, e reaplicar não muda nada.
--
-- **O dado é da CAPES, não do Sabemos.** Cada linha de `producao_declaracao` é uma
-- declaração de um programa na Sucupira, com o identificador da CAPES
-- (`ID_ADD_PRODUCAO_INTELECTUAL`) e o título como foi declarado. `producao_obra`
-- junta as declarações da mesma obra: pelo DOI quando houver, senão pela
-- `identidadeObra` do título (a do resto do projeto). Nada aqui é inferido além
-- disso: sem resumo, sem macrotema, sem ecossistema.
--
-- **Pessoas.** O código de pessoa da CAPES (`pessoa_capes`) serve para ligar a
-- produção ao orientador pela ponte, não para exibir nem ranquear (decisão 6).
--
-- **O carimbo é do próprio conjunto.** `producao_meta` é gravada na mesma carga,
-- com o hash dos arquivos da CAPES (`capes/estado.json`), das bases do RI e dos
-- lotes de que a ponte saiu, e da planilha de conferência. Derivado por
-- `npm run indice:producao`.

create table if not exists producao_obra (
  -- 16 hex do SHA-256 da chave da obra: 'doi:<doi>' ou tipo e `identidadeObra` do
  -- título, mais o ISSN no artigo e o título do livro no capítulo (`chaveTitulo`).
  id text primary key check (id ~ '^[0-9a-f]{16}$'),
  tipo text not null check (tipo in ('artigo', 'anais', 'livro', 'capitulo')),
  titulo text not null,
  doi text,
  idioma text,
  -- Periódico (com ISSN), evento ou livro em que saiu, como a CAPES publicou.
  veiculo text,
  ano_min int not null,
  ano_max int not null,
  declaracoes int not null check (declaracoes > 0),
  programas int not null check (programas > 0)
);
create index if not exists producao_obra_titulo_trgm_idx on producao_obra using gin (titulo gin_trgm_ops);
create index if not exists producao_obra_doi_idx on producao_obra (doi) where doi is not null;

create table if not exists producao_declaracao (
  id bigint primary key,                     -- ID_ADD_PRODUCAO_INTELECTUAL
  obra_id text not null references producao_obra (id) on delete cascade,
  programa text not null,                    -- CD_PROGRAMA_IES, o código oficial do programa
  ano_base int not null,
  quadrienio text not null check (quadrienio in ('2017-2020', '2021-2024')),
  tipo text not null check (tipo in ('artigo', 'anais', 'livro', 'capitulo')),
  titulo text not null,                      -- NM_PRODUCAO, como foi declarado
  doi text,
  -- A CAPES desconsiderou a declaração na avaliação (IN_GLOSA = 1). Fica, marcada.
  glosada boolean not null
);
create index if not exists producao_declaracao_obra_idx on producao_declaracao (obra_id);
create index if not exists producao_declaracao_programa_idx on producao_declaracao (programa, ano_base);

create table if not exists producao_autor (
  declaracao_id bigint not null references producao_declaracao (id) on delete cascade,
  ordem int not null,
  nome text not null,
  -- DOCENTE, DISCENTE, PARTICIPANTE EXTERNO, EGRESSO, PÓS-DOC ou '-', como a CAPES publica.
  tipo text not null,
  pessoa_capes bigint,
  categoria_docente text,
  primary key (declaracao_id, ordem)
);
create index if not exists producao_autor_pessoa_idx on producao_autor (pessoa_capes) where pessoa_capes is not null;

-- Produção ligada a uma tese ou dissertação do catálogo da CAPES: pela produção
-- (ID_ADD_TRABALHO_CONCLUSAO_CT) ou pela tese (ID_ADD_PRODUCAO_VINCULO_CT).
create table if not exists producao_vinculo_tese (
  declaracao_id bigint not null references producao_declaracao (id) on delete cascade,
  tese_capes_id bigint not null,
  origem text not null check (origem in ('producao', 'tese', 'ambas')),
  primary key (declaracao_id, tese_capes_id)
);
create index if not exists producao_vinculo_tese_tese_idx on producao_vinculo_tese (tese_capes_id);

-- Tese do catálogo da CAPES ligada à do RI (etapa 2, scripts/capes-ponte.mjs). Uma
-- tese do RI pode receber mais de um registro da CAPES (trabalho em dupla).
create table if not exists ponte_tese_ri (
  tese_capes_id bigint not null,
  url_ri text not null,
  documento_id text not null,                -- `identidadeObra` do título do RI, como `documento.id`
  confianca text not null check (confianca in ('exato', 'provavel')),
  regra text not null,
  programa text not null,
  ano_base int not null,
  orientador_capes_id bigint,
  -- Só pares com o orientador confirmado podem levar produção à página dele (etapa 4).
  orientador_confere boolean not null,
  autor_confere boolean not null,
  -- Decisão humana da planilha de conferência: 'mesma', 'duvida' ou NULL. 'outra' não entra.
  conferencia text check (conferencia in ('mesma', 'duvida')),
  primary key (tese_capes_id, url_ri)
);
create index if not exists ponte_tese_ri_url_idx on ponte_tese_ri (url_ri);
create index if not exists ponte_tese_ri_documento_idx on ponte_tese_ri (documento_id);
create index if not exists ponte_tese_ri_orientador_idx on ponte_tese_ri (orientador_capes_id) where orientador_confere;

create table if not exists producao_meta (
  id boolean primary key default true check (id),
  sha256_capes text not null,
  sha256_pos text not null,
  sha256_lotes text not null,
  sha256_conferencia text not null,
  gerado_em timestamptz not null,
  obras int not null,
  declaracoes int not null,
  autores int not null,
  vinculos int not null,
  pontes int not null
);

alter table producao_obra enable row level security;
alter table producao_declaracao enable row level security;
alter table producao_autor enable row level security;
alter table producao_vinculo_tese enable row level security;
alter table ponte_tese_ri enable row level security;
alter table producao_meta enable row level security;
drop policy if exists leitura_publica on producao_obra;
drop policy if exists leitura_publica on producao_declaracao;
drop policy if exists leitura_publica on producao_autor;
drop policy if exists leitura_publica on producao_vinculo_tese;
drop policy if exists leitura_publica on ponte_tese_ri;
drop policy if exists leitura_publica on producao_meta;
create policy leitura_publica on producao_obra for select to anon, authenticated using (true);
create policy leitura_publica on producao_declaracao for select to anon, authenticated using (true);
create policy leitura_publica on producao_autor for select to anon, authenticated using (true);
create policy leitura_publica on producao_vinculo_tese for select to anon, authenticated using (true);
create policy leitura_publica on ponte_tese_ri for select to anon, authenticated using (true);
create policy leitura_publica on producao_meta for select to anon, authenticated using (true);

comment on table producao_obra is 'Obra da produção intelectual declarada à CAPES (ADR 007): declarações juntas por DOI ou pela identidadeObra do título. Derivado: npm run indice:producao.';
comment on table producao_declaracao is 'Uma declaração de um programa à CAPES (Sucupira), com o identificador e o título como foram publicados.';
comment on table producao_autor is 'Autores de cada declaração, na ordem da CAPES. pessoa_capes liga, não exibe (ADR 007, decisão 6).';
comment on table producao_vinculo_tese is 'Produção ligada a uma tese ou dissertação do catálogo da CAPES.';
comment on table ponte_tese_ri is 'Tese do catálogo da CAPES ligada à do RI, obra a obra (ADR 007, etapa 2).';
comment on table producao_meta is 'Carimbo da produção: hashes da CAPES, das bases e lotes do RI e da conferência, gravados na mesma carga.';
