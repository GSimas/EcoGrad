import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amostrar, chaveNome, lerDecisoes, ligar, nomesConcordam, placar, planilha, semelhanca } from '../scripts/capes-ponte.mjs';

const capes = (o) => ({ id: '1', titulo: 'Título da CAPES', discente: 'ANA MARIA DA SILVA', ano: 2022, grau: 'MESTRADO', orientador: 'JOAO PEREIRA SOUZA', orientadorId: '9', programa: '41001010001P1', ...o });
const ri = (o) => ({ url: 'https://ri/handle/1/1', titulo: 'Outro título qualquer', autores: ['Silva, Ana Maria Da'], ano: '2022', nivel_academico: 'Dissertação (Mestrado)', orientador: 'Souza, João Pereira', co_orientadores: [], ...o });
const um = (c, teses) => ligar([capes(c)], teses)[0];

test('nomes: ordem, acento e partículas não contam', () => {
  assert.equal(chaveNome('ANA MARIA DA SILVA'), chaveNome('Silva, Ana Maria Da'));
  assert.ok(nomesConcordam('TATIANA BEZ BATTI TITERICZ', 'Titericz, Tatiana'));
  assert.ok(!nomesConcordam('ANA DA SILVA', 'Silva, Maria Da'), 'só o sobrenome em comum não basta');
  assert.ok(!nomesConcordam('ANA ANA SILVA', 'Costa, Ana'), 'parte repetida conta uma vez');
});

test('semelhança vai de 0 a 1 e ignora palavras curtas', () => {
  assert.equal(semelhanca('Gestão da água', 'GESTAO DE AGUA'), 1);
  assert.equal(semelhanca('Desenvolvimento de chocolate', 'Viabilidade de cepas'), 0);
  assert.equal(semelhanca('a de o', 'a de o'), 0);
});

test('exato pelo título, e pelo título sem pontuação nem espaços', () => {
  assert.equal(um({ titulo: 'REDES E ÁGUA' }, [ri({ titulo: 'Redes e  água' })]).regra, 'titulo');
  const p = um({ titulo: 'MAPEAMENTO E CA RTAS: UM ESTUDO' }, [ri({ titulo: 'Mapeamento e cartas - um estudo' })]);
  assert.deepEqual([p.confianca, p.regra], ['exato', 'titulo_sem_pontuacao']);
});

test('título repetido no RI só liga quando o autor desempata', () => {
  const a = ri({ titulo: 'Memorial' }), b = ri({ titulo: 'Memorial', url: 'https://ri/handle/1/2', autores: ['Costa, Rui Alves'] });
  assert.equal(um({ titulo: 'MEMORIAL' }, [b, a]).ri.url, a.url);
  assert.equal(um({ titulo: 'MEMORIAL', discente: 'PEDRO NUNES LIMA' }, [a, b]).confianca, null);
});

test('a mesma tese em duas coleções não é ambígua', () => {
  assert.equal(um({ titulo: 'MEMORIAL' }, [ri({ titulo: 'Memorial' }), ri({ titulo: 'Memorial' })]).confianca, 'exato');
});

test('discente e mesmo ano é provável, mesmo com título sem relação, e sinaliza o que não confere', () => {
  const p = um({ titulo: 'MONTAJE; MODERNIDAD' }, [ri({ nivel_academico: 'Tese (Doutorado)', orientador: 'Costa, Rui Alves' })]);
  assert.deepEqual([p.confianca, p.regra, p.nivelConfere, p.orientadorConfere], ['provavel', 'discente_ano', false, false]);
});

test('ano vizinho exige o mesmo nível e apoio de orientador ou título', () => {
  assert.equal(um({}, [ri({ ano: '2023' })]).regra, 'discente_ano_vizinho');
  assert.equal(um({}, [ri({ ano: '2023', nivel_academico: 'Tese (Doutorado)' })]).confianca, null);
  assert.equal(um({}, [ri({ ano: '2023', orientador: 'Costa, Rui Alves' })]).confianca, null);
  assert.equal(um({}, [ri({ ano: '2018' })]).regra, 'sem_tese_no_ano', 'o mestrado antigo de quem fez doutorado');
});

test('na dúvida não liga: homônimos no ano, e tese já ocupada por título', () => {
  assert.equal(um({}, [ri(), ri({ url: 'https://ri/handle/1/2' })]).regra, 'ambiguo');
  const [a, b] = ligar([capes({ id: '1', titulo: 'TRABALHO DIFERENTE' }), capes({ id: '2', titulo: 'OUTRO TÍTULO QUALQUER' })], [ri()]);
  assert.equal(a.confianca, null);
  assert.equal(b.confianca, 'exato');
  assert.equal(um({ discente: 'NINGUEM CONHECIDO' }, [ri()]).regra, 'discente_ausente');
});

test('o coorientador do RI também confere o orientador; nível profissional conta como o acadêmico', () => {
  const p = um({ grau: 'MESTRADO PROFISSIONAL' }, [ri({ orientador: 'Costa, Rui Alves', co_orientadores: ['Souza, João Pereira'] })]);
  assert.ok(p.orientadorConfere && p.nivelConfere);
  // ...mas não leva a produção dele à página do orientador do RI, que é outra pessoa.
  assert.equal(p.orientadorPrincipalConfere, false);
  assert.equal(um({}, [ri()]).orientadorPrincipalConfere, true);
  assert.equal(um({ orientador: '' }, [ri()]).orientadorPrincipalConfere, false);
});

test('a planilha guarda as decisões ao ser refeita, e o placar conta por grupo', () => {
  const amostra = amostrar(ligar([capes({ titulo: 'ALGO; "ENTRE ASPAS"' })], [ri()]));
  assert.equal(amostra[0].grupo, 'suspeito');
  // Como o Excel devolve: com maiúscula e acento na decisão.
  const editada = planilha(amostra).replace('\n;;', '\nDúvida;"ver; depois";');
  const decisoes = lerDecisoes(editada);
  assert.deepEqual([...decisoes.values()], [{ decisao: 'duvida', observacao: 'ver; depois' }]);
  assert.deepEqual(lerDecisoes(planilha(amostra, decisoes)), decisoes);
  assert.deepEqual(placar(amostra, decisoes), { suspeito: { total: 1, pendente: 0, mesma: 0, outra: 0, duvida: 1 } });
  assert.throws(() => lerDecisoes(editada.replace('Dúvida', 'talvez')), /Decisão inválida/);
});
