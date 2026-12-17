/**
 * Conferência da produção declarada à CAPES (ADR 007, etapa 3), chamada por `indice-conferir`.
 *
 * Separada para poder rodar contra qualquer cliente `pg`: o teste a usa num Postgres local só com as
 * tabelas da produção e um `indice_meta` mínimo, sem precisar do índice inteiro.
 *
 * Devolve as linhas de relatório e os problemas; não imprime nem sai. Opcional até `producao.sql` ser
 * aplicado (devolve `instalada: false`); instalada, tudo aqui precisa passar.
 */

/** Abaixo disto a carga está claramente truncada: são ~80 mil obras em dois quadriênios. */
export const MINIMO_OBRAS = 50000;
const QUADRIENIOS = ['2017-2020', '2021-2024'];

export async function conferirProducao(cliente) {
  const { rows: [{ instalada }] } = await cliente.query(
    "select to_regclass('public.producao_obra') is not null and to_regclass('public.producao_meta') is not null as instalada",
  );
  if (!instalada) return { instalada: false, linhas: ['produção da CAPES   não instalada (indice/producao.sql não aplicado)'], problemas: [] };

  const linhas = [];
  const problemas = [];
  const { rows: [meta] } = await cliente.query('select * from producao_meta');
  if (!meta) return { instalada: true, linhas, problemas: ['producao_meta vazia: a carga da produção não chegou ao fim'] };

  const { rows: [c] } = await cliente.query(`
    select
      (select count(*) from producao_obra) as obras,
      (select count(*) from producao_declaracao) as declaracoes,
      (select count(*) from producao_autor) as autores,
      (select count(*) from producao_vinculo_tese) as vinculos,
      (select count(*) from ponte_tese_ri) as pontes
  `);
  for (const [k, v] of Object.entries(c)) linhas.push(`${`produção ${k}`.padEnd(20)} ${Number(v).toLocaleString('pt-BR')}`);

  // O carimbo descreve as tabelas.
  for (const k of Object.keys(c)) {
    if (Number(c[k]) !== Number(meta[k])) problemas.push(`producao_meta diz ${meta[k]} ${k}, e há ${c[k]}: carga da produção incompleta`);
  }
  if (Number(c.obras) < MINIMO_OBRAS) problemas.push(`só ${c.obras} obras da CAPES: produção truncada`);
  if (!Number(c.pontes)) problemas.push('ponte_tese_ri vazia: nenhuma tese do RI chegaria à produção');

  // A ponte saiu da mesma base que o índice: carimbo diferente quer dizer que uma das duas cargas é velha,
  // e uma tese do RI poderia apontar para documento que não existe mais.
  const { rows: [carimbo] } = await cliente.query(`
    select p.sha256_pos = i.sha256_pos and p.sha256_lotes is not distinct from i.sha256_lotes as confere
    from producao_meta p, indice_meta i
  `);
  if (carimbo?.confere !== true) problemas.push('producao_meta tem base do RI diferente de indice_meta: rode indice:producao junto com indice:derivar');

  // Os dois quadriênios e os quatro tipos precisam estar lá: falta de um é coleta pela metade.
  const { rows: porQuadrienio } = await cliente.query('select quadrienio, count(*)::int as n from producao_declaracao group by 1');
  for (const q of QUADRIENIOS) if (!porQuadrienio.some((r) => r.quadrienio === q)) problemas.push(`nenhuma declaração do quadriênio ${q}`);
  const { rows: porTipo } = await cliente.query('select tipo, count(*)::int as n from producao_obra group by 1 order by 1');
  linhas.push(`obras por tipo       ${porTipo.map((r) => `${r.tipo} ${r.n.toLocaleString('pt-BR')}`).join(' · ')}`);
  for (const t of ['anais', 'artigo', 'capitulo', 'livro']) if (!porTipo.some((r) => r.tipo === t)) problemas.push(`nenhuma obra do tipo ${t}`);

  // Toda ponte aponta para uma obra do índice: é por `documento_id` que a página da tese a encontra.
  const { rows: [{ orfas }] } = await cliente.query(
    'select count(*)::int as orfas from ponte_tese_ri p where not exists (select 1 from documento d where d.id = p.documento_id)',
  );
  if (orfas) problemas.push(`${orfas} pares da ponte apontam para documento que não está no índice`);

  // Contar não basta: a cadeia que a tela vai percorrer precisa responder.
  let t = Date.now();
  const { rows: [{ teses }] } = await cliente.query(`
    select count(distinct p.url_ri)::int as teses
    from ponte_tese_ri p
    join producao_vinculo_tese v on v.tese_capes_id = p.tese_capes_id
    join producao_declaracao d on d.id = v.declaracao_id
  `);
  linhas.push(`teses com produção  ${teses.toLocaleString('pt-BR')} (ponte → vínculo → declaração) em ${Date.now() - t} ms`);
  if (!teses) problemas.push('nenhuma tese do RI chega a uma produção pela ponte e pelos vínculos');

  // A procedência mostra o nome do programa: código sem nome sairia como código cru na tela.
  const { rows: [{ programas, sem_nome: semNome }] } = await cliente.query(`
    select (select count(*)::int from producao_programa) as programas,
           (select count(*)::int from (select programa from producao_declaracao union select programa from ponte_tese_ri) p
             where not exists (select 1 from producao_programa g where g.codigo = p.programa)) as sem_nome
  `);
  linhas.push(`programas com nome   ${programas}`);
  if (semNome) problemas.push(`${semNome} código(s) de programa sem nome em producao_programa`);

  // A função que a página da tese chama, numa tese que tem produção: precisa trazer obras e o carimbo certo.
  const { rows: [alvo] } = await cliente.query(
    'select p.url_ri from ponte_tese_ri p join producao_vinculo_tese v on v.tese_capes_id = p.tese_capes_id order by p.url_ri limit 1',
  );
  if (alvo) {
    t = Date.now();
    const { rows: [{ resposta }] } = await cliente.query('select producao_da_tese($1) as resposta', [alvo.url_ri]);
    linhas.push(`producao_da_tese     ${resposta?.obras?.length ?? 0} obra(s) para ${alvo.url_ri} em ${Date.now() - t} ms`);
    if (!resposta?.teses?.length || !resposta?.obras?.length) problemas.push(`producao_da_tese não trouxe a tese e as obras de ${alvo.url_ri}`);
    if (resposta?.sha256_pos !== meta.sha256_pos || resposta?.sha256_lotes !== meta.sha256_lotes) problemas.push('producao_da_tese devolve um carimbo diferente de producao_meta');
  }

  // Página do orientador: a coluna nasce falsa num banco antigo; toda falsa é carga de antes da etapa 4.
  const { rows: [{ principais }] } = await cliente.query(
    'select count(*)::int as principais from ponte_tese_ri where orientador_principal_confere',
  );
  linhas.push(`orientador do RI     ${principais} par(es) da ponte com o orientador da CAPES igual ao do RI`);
  if (!principais) problemas.push('nenhum par da ponte com orientador_principal_confere: carga feita antes da coluna existir');
  const { rows: [orientador] } = await cliente.query(
    'select array_agg(url_ri) as urls from ponte_tese_ri where orientador_principal_confere and orientador_capes_id = '
    + '(select orientador_capes_id from ponte_tese_ri where orientador_principal_confere order by url_ri limit 1)',
  );
  if (orientador?.urls) {
    t = Date.now();
    const { rows: [{ resposta }] } = await cliente.query('select producao_do_orientador($1) as resposta', [orientador.urls]);
    linhas.push(`producao_do_orientador ${resposta?.pessoas?.[0]?.obras?.length ?? 0} obra(s) de ${orientador.urls.length} tese(s) em ${Date.now() - t} ms`);
    if (resposta?.pessoas?.length !== 1) problemas.push('producao_do_orientador não trouxe exatamente uma pessoa para as teses de um só orientador');
    if (resposta?.sha256_pos !== meta.sha256_pos) problemas.push('producao_do_orientador devolve um carimbo diferente de producao_meta');
  }

  // Página da coleção: o programa com mais obras, a primeira página e o filtro de tipo.
  const { rows: [maior] } = await cliente.query('select programa from producao_declaracao group by 1 order by count(distinct obra_id) desc limit 1');
  if (maior) {
    t = Date.now();
    const { rows: [{ resposta: r }] } = await cliente.query('select producao_do_programa($1) as resposta', [maior.programa]);
    const { rows: [{ resposta: f }] } = await cliente.query("select producao_do_programa($1, 'artigo', 1) as resposta", [maior.programa]);
    linhas.push(`producao_do_programa ${r?.total ?? 0} obra(s) de ${maior.programa}, páginas de ${r?.obras?.length ?? 0}, em ${Date.now() - t} ms`);
    if (!r?.total || r.obras?.length !== Math.min(20, r.total)) problemas.push('producao_do_programa não devolveu a primeira página do maior programa');
    if (f?.filtradas !== r?.por_tipo?.artigo) problemas.push('producao_do_programa filtrou por tipo com contagem diferente de por_tipo');
    if (r?.sha256_pos !== meta.sha256_pos) problemas.push('producao_do_programa devolve um carimbo diferente de producao_meta');
  }

  // Complemento do OpenAlex: opcional até a tabela existir. Vazia é falta do arquivo da coleta, e a tela segue sem ele.
  const { rows: [{ openalex }] } = await cliente.query("select to_regclass('public.producao_openalex') is not null as openalex");
  if (openalex) {
    const { rows: [x] } = await cliente.query(`
      select count(*)::int as ligadas, count(*) filter (where via = 'doi')::int as por_doi, max(coletado_em)::text as em,
             (select obra_id from producao_openalex order by obra_id limit 1) as amostra
      from producao_openalex`);
    linhas.push(`openalex             ${x.ligadas.toLocaleString('pt-BR')} obra(s), ${x.por_doi.toLocaleString('pt-BR')} pelo DOI, de ${x.em ?? 'nenhuma coleta'}`);
    if (!x.ligadas) problemas.push('producao_openalex vazia: openalex/producao.json.gz não foi lido por indice:producao');
    else {
      const { rows: [{ bloco }] } = await cliente.query('select producao_openalex_da($1) as bloco', [x.amostra]);
      if (!bloco?.id || typeof bloco.citacoes !== 'number') problemas.push('producao_openalex_da não devolve o bloco de uma obra que tem par');
    }
  } else linhas.push('openalex             não instalado (aplique de novo indice/producao.sql)');

  // Ponte das pessoas: opcional até a tabela existir. Vazia é carga sem `ponte_pessoa_ri.csv`; os autores não abrem
  // ninguém. A resposta das funções leva o nome do RI, e nunca o código da pessoa (decisão 6).
  const { rows: [{ pontePessoa }] } = await cliente.query("select to_regclass('public.ponte_pessoa_ri') is not null as \"pontePessoa\"");
  if (pontePessoa) {
    const { rows: [x] } = await cliente.query(`
      select count(*)::int as pessoas,
             (select count(*)::int from producao_autor a join ponte_pessoa_ri s on s.pessoa_capes = a.pessoa_capes) as autorias,
             (select count(*)::int from producao_autor) as total,
             (select a.declaracao_id from producao_autor a join ponte_pessoa_ri s on s.pessoa_capes = a.pessoa_capes
              order by a.declaracao_id limit 1) as amostra
      from ponte_pessoa_ri`);
    linhas.push(`ponte das pessoas    ${x.pessoas.toLocaleString('pt-BR')} pessoa(s); ${x.autorias.toLocaleString('pt-BR')} de ${x.total.toLocaleString('pt-BR')} autorias abrem a pessoa no Sabemos`);
    if (!x.pessoas) problemas.push('ponte_pessoa_ri vazia: carga sem ponte_pessoa_ri.csv (rode npm run indice:producao)');
    else {
      const { rows: [{ autores }] } = await cliente.query('select producao_autores_da($1) as autores', [x.amostra]);
      if (!autores?.some?.((a) => typeof a.sabemos === 'string' && a.sabemos)) problemas.push('producao_autores_da não devolve o nome no Sabemos de um autor ligado');
      if (autores?.some?.((a) => 'pessoa_capes' in a)) problemas.push('producao_autores_da devolve o código da pessoa (decisão 6)');
    }
  } else linhas.push('ponte das pessoas    não instalada (aplique de novo indice/producao.sql)');

  // Como a tela vai buscar: algumas palavras, pelo índice de trigramas. Similaridade (`%`) com o título
  // inteiro leva ~1 s, porque um título longo tem trigramas demais; um trecho curto leva dezenas de ms.
  const { rows: [amostra] } = await cliente.query('select titulo from producao_obra where length(titulo) > 30 order by id limit 1');
  const trecho = String(amostra?.titulo ?? '').split(/\s+/).slice(0, 3).join(' ');
  t = Date.now();
  const { rows: achadas } = await cliente.query("select id from producao_obra where titulo ilike '%' || $1 || '%' limit 5", [trecho]);
  linhas.push(`busca por título     ${achadas.length} obra(s) para "${trecho}" em ${Date.now() - t} ms`);
  if (!achadas.length) problemas.push(`a busca no título não acha "${trecho}", que está no título de uma obra`);

  return { instalada: true, linhas, problemas };
}
