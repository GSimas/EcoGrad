-- Feedback das respostas do UFSCão (ADR 004, E11): os botões "Boa resposta" e "Resposta ruim".
-- Pode ser aplicado mais de uma vez. Não faz parte do índice: nenhuma carga apaga esta tabela.
--
-- Ninguém lê nem grava a tabela pela chave pública: o site só chama `enviar_feedback`, e quem lê é o dono, no
-- painel do Supabase. A pergunta e a resposta só chegam aqui quando a pessoa marca isso na janela.

create table if not exists feedback_ufscao (
  id         bigint generated always as identity primary key,
  criado_em  timestamptz not null default now(),
  voto       text not null check (voto in ('boa', 'ruim')),
  problema   text check (problema ~ '^[a-z-]{1,40}$'),
  comentario text check (char_length(comentario) <= 4000),
  modelo     text check (char_length(modelo) <= 200),
  tela       text not null check (tela in ('acervo', 'aprofundada', 'analise', 'catalogo')),
  pergunta   text check (char_length(pergunta) <= 8000),
  resposta   text check (char_length(resposta) <= 20000)
);
create index if not exists feedback_ufscao_criado_em_idx on feedback_ufscao (criado_em);

alter table feedback_ufscao enable row level security;
-- O Supabase concede tudo a `anon` em tabela nova; sem política, o RLS já nega, e aqui a permissão também sai.
revoke all on feedback_ufscao from anon, authenticated;

create or replace function enviar_feedback(voto text, tela text, problema text default null, comentario text default null,
  modelo text default null, pergunta text default null, resposta text default null)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  -- ponytail: teto único por hora, e não por pessoa; com uso real, trocar por limite por visitante no Worker.
  if (select count(*) from public.feedback_ufscao f where f.criado_em > now() - interval '1 hour') >= 100 then
    raise exception 'Muitos feedbacks na última hora. Tente de novo mais tarde.' using errcode = 'PT429';
  end if;
  insert into public.feedback_ufscao (voto, tela, problema, comentario, modelo, pergunta, resposta)
  values (enviar_feedback.voto, enviar_feedback.tela, nullif(btrim(enviar_feedback.problema), ''),
          nullif(btrim(enviar_feedback.comentario), ''), left(enviar_feedback.modelo, 200),
          left(enviar_feedback.pergunta, 8000), left(enviar_feedback.resposta, 20000));
end;
$$;
grant execute on function enviar_feedback(text, text, text, text, text, text, text) to anon, authenticated;
