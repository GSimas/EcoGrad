import assert from 'node:assert/strict';
import {test} from 'node:test';
import {lerGrafico, limparMermaid, opcaoDoGrafico, partesDaResposta, textoSemBlocos} from '../src/lib/ufscao-blocos';
import {REGRA_HABILIDADES} from '../src/lib/ufscao-habilidades';
import {citacoesInvalidas} from '../src/lib/ufscao-acervo';
import {historicoEnviado, LIMITE_HISTORICO} from '../src/lib/ia-contexto';
import {markdownParaHtml} from '../src/lib/markdown';
import {configCortesia, type ConfigIA} from '../src/lib/provedores-ia';
import {conversarComIA} from '../src/services/conversar-ia';

const GRAFICO='{"tipo":"barras","titulo":"T","categorias":["a","b"],"series":[{"nome":"n","valores":[12,5]}]}';

test('a resposta se divide em texto, gráfico e diagrama, e cerca de outra linguagem fica no texto',()=>{
 const p=partesDaResposta(`Antes\n\`\`\`grafico\n${GRAFICO}\n\`\`\`\nMeio\n\`\`\`js\n\`\`\`mermaid\n\`\`\`\n~~~mermaid\nflowchart LR\n~~~`);
 assert.deepEqual(p.map(x=>x.tipo),['texto','grafico','texto','mermaid']);
 assert.match(p[2].conteudo,/```js\n```mermaid\n```/);
 const aberta=partesDaResposta('Oi\n```mermaid\nflowchart LR\n  A-->').at(-1)!;
 assert.equal(aberta.tipo,'mermaid');assert.equal(aberta.aberta,true);
 assert.deepEqual(partesDaResposta(''),[]);
});

test('o exemplo do prompt é um gráfico válido, e número em bloco não conta como citação',()=>{
 const exemplo=partesDaResposta(REGRA_HABILIDADES).find(p=>p.tipo==='grafico')!;
 const g=lerGrafico(exemplo.conteudo)!;
 assert.equal(g.categorias.length,3);
 assert.equal((opcaoDoGrafico(g).series as unknown[]).length,1);
 const resposta=`Veja [1].\n\`\`\`grafico\n{"tipo":"linha","categorias":["a"],"series":[{"valores":[99]}]}\n\`\`\``;
 assert.deepEqual(citacoesInvalidas(resposta,3),[]);
 assert.equal(textoSemBlocos(resposta),'Veja [1].');
});

test('gráfico com dados que não fecham é recusado em vez de desenhado errado',()=>{
 assert.ok(lerGrafico(GRAFICO));
 assert.ok(lerGrafico(GRAFICO.replace('[12,5]','[12,null,]')),'vírgula sobrando não derruba');
 for(const ruim of ['[12]','[12,"5"]','[12,5,7]','"12"'])assert.equal(lerGrafico(GRAFICO.replace('[12,5]',ruim)),null,ruim);
 for(const ruim of ['','null','[]','{"tipo":"radar"}',GRAFICO.replace('barras','mapa')])assert.equal(lerGrafico(ruim),null,ruim);
 assert.equal(lerGrafico(GRAFICO.replace('barras','pizza').replace('[12,5]','[12,-5]')),null);
 assert.equal(lerGrafico(GRAFICO.replace('"a"','"[[Silva, Ana]]"'))!.categorias[0],'Silva, Ana');
});

test('o diagrama chega ao Mermaid sem configuração, cor nem endereço',()=>{
 const limpo=limparMermaid('---\nconfig:\n  themeCSS: x\n---\n%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\n  A["[[Silva, Ana]]"] --> B@{ img: "https://mau.example/x.png?q=1" }\n  style A fill:url(https://mau.example)\n  click A "https://mau.example"');
 assert.doesNotMatch(limpo,/mau\.example|config|init|style|click|\[\[/);
 assert.match(limpo,/^flowchart LR\n {2}A\["Silva, Ana"\] --> B/);
});

test('markdown de resposta longa: código, citação, régua e lista que continua o número',()=>{
 const html=markdownParaHtml('1. um\n\n2. dois\n\n> citado\n> mais\n\n---\n\n```sql\nselect **a** < 1\n```');
 assert.match(html,/<ol>\n<li>um/);assert.match(html,/<ol start="2">\n<li>dois/);
 assert.match(html,/<blockquote><p>citado mais<\/p><\/blockquote>/);assert.match(html,/<hr>/);
 assert.match(html,/<pre><code>select \*\*a\*\* &lt; 1<\/code><\/pre>/);
});

test('a resposta que não cabe no histórico vai cortada, com a pergunta dela, e não some',()=>{
 const h=historicoEnviado([{role:'user',content:'faça a síntese'},{role:'assistant',content:'x'.repeat(LIMITE_HISTORICO*2)},{role:'user',content:'e agora?'}]);
 assert.deepEqual(h.map(m=>m.role),['user','assistant','user']);
 assert.ok(h.reduce((n,m)=>n+m.content.length,0)<=LIMITE_HISTORICO+60);
 assert.match(h[1].content,/cortada aqui por tamanho/);
});

const sse=(texto:string,fim:string)=>new Response(`data: ${JSON.stringify({choices:[{delta:{content:texto},finish_reason:fim}]})}\n\n`);
const cfg:ConfigIA={provedor:'openai',modelo:'m',baseUrl:'https://api.openai.com/v1',chave:'sk'};
const comRespostas=async(respostas:Response[],run:(corpos:Array<{messages:Array<{role:string;content:string}>}>)=>Promise<void>)=>{
 const f=globalThis.fetch;const corpos:Array<{messages:Array<{role:string;content:string}>}>=[];
 globalThis.fetch=(async(_u:unknown,o:{body:string})=>{corpos.push(JSON.parse(o.body));return respostas.shift()!;}) as unknown as typeof fetch;
 try{await run(corpos);}finally{globalThis.fetch=f;}
};

test('resposta cortada pelo teto do provedor continua sozinha de onde parou',async()=>{
 await comRespostas([sse('Parte um, ','length'),sse('parte dois.','stop')],async corpos=>{
  const vistos:string[]=[];
  const texto=await conversarComIA(cfg,'s',[{role:'user',content:'p'}],t=>vistos.push(t),new AbortController().signal);
  assert.equal(texto,'Parte um, parte dois.');assert.equal(vistos.at(-1),texto);
  assert.deepEqual(corpos[1].messages.map(m=>m.role),['system','user','assistant','user']);
  assert.equal(corpos[1].messages[2].content,'Parte um, ');
 });
});

test('na cortesia o corte não gasta outra pergunta: a resposta fica, fecha o bloco e avisa',async()=>{
 await comRespostas([sse('Veja\n```mermaid\nflowchart LR','length')],async corpos=>{
  const texto=await conversarComIA(configCortesia(),'s',[{role:'user',content:'p'}],()=>{},new AbortController().signal,'responder');
  assert.equal(corpos.length,1);assert.match(texto,/limite de tamanho da cortesia/);
  assert.deepEqual(partesDaResposta(texto).map(p=>p.tipo),['texto','mermaid','texto']);
 });
});

test('os deslizes que o Mermaid recusa são consertados, e o que já estava certo não muda',()=>{
  const linha=limparMermaid('timeline\n  title A: b\n  section 1976–1989 : Fundação\n    1984–1986 : Temas: Energia, Controle\n    1994: Dissertação : Tese\n    Temas: Baterias');
  assert.equal(linha,'timeline\n  title A: b\n  section 1976–1989 – Fundação\n    1984–1986 : Temas – Energia, Controle\n    1994: Dissertação : Tese\n    Temas: Baterias');
  assert.equal(limparMermaid('flowchart TD\n A[Um (dois)] -->|a (b)| B{c (d)}'),'flowchart TD\n A["Um (dois)"] -->|"a (b)"| B{"c (d)"}');
  for(const certo of ['flowchart TD\n A["Nome [x] |y|"] --> B[(Base)]\n B --> C[[Sub]]','mindmap\n  root((A: b))\n    B [c]'])assert.equal(limparMermaid(certo),certo);
});
