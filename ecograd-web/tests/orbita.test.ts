import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gerarOrbita } from '../src/lib/orbit';
import { opcaoOrbitaRadial } from '../src/lib/orbita-radial';
import type { Documento } from '../src/types';

const doc = (p: Partial<Documento>): Documento => ({
  titulo: 'T', nivel_academico: 'Dissertações', autores: [], orientador: '', co_orientadores: [],
  palavras_chave: [], macrotema: '', resumo: '', programa_origem: 'PPG', url: '', ano: 2020, ...p,
});

// Bia orienta dois grupos que não se misturam: {Ana, Caio, Gil} e {Davi, Eva, Fred}; Caio também trabalha com Davi.
const base = [
  doc({ titulo: 'A1', autores: ['Ana', 'Caio', 'Gil'], orientador: 'Bia', palavras_chave: ['solo', 'água'], ano: 2018 }),
  doc({ titulo: 'A2', autores: ['Ana', 'Caio', 'Gil'], orientador: 'Bia', palavras_chave: ['solo'], ano: 2019 }),
  doc({ titulo: 'B1', autores: ['Davi', 'Eva', 'Fred'], orientador: 'Bia', palavras_chave: ['redes'], ano: 2021 }),
  doc({ titulo: 'B2', autores: ['Davi', 'Eva', 'Fred'], orientador: 'Bia', palavras_chave: ['redes', 'grafos'], ano: 2022 }),
  doc({ titulo: 'X', autores: ['Caio', 'Davi'], orientador: 'Zé', ano: 2023 }),
  doc({ titulo: 'D', autores: ['Hugo', 'Ivo'], orientador: 'Bia', ano: 2024 }),
];
const peso = (r: ReturnType<typeof gerarOrbita>, a: string, b: string) =>
  r.links.find((l) => (l.source === a && l.target === b) || (l.source === b && l.target === a))?.peso;

test('pessoas: ligações diretas com peso, inclusive entre vizinhos fora do foco', () => {
  const r = gerarOrbita(base, 'Bia', { modo: 'pessoas' });
  assert.deepEqual(r.nodes.map((n) => n.id).sort(), ['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Fred', 'Gil', 'Hugo', 'Ivo']);
  assert.equal(peso(r, 'Bia', 'Ana'), 2);
  assert.equal(peso(r, 'Ana', 'Caio'), 2);
  assert.equal(peso(r, 'Caio', 'Davi'), 1, 'ligação vinda de um trabalho sem o foco');
  assert.equal(r.nodes.find((n) => n.id === 'Bia')?.shape, 'diamond');
});

test('grupos e ponte saem das ligações entre vizinhos', () => {
  const r = gerarOrbita(base, 'Bia', { modo: 'pessoas' });
  assert.equal(r.grupos.length, 2);
  const cor = (id: string) => r.nodes.find((n) => n.id === id)?.color;
  assert.equal(cor('Ana'), cor('Caio'));
  assert.notEqual(cor('Ana'), cor('Eva'));
  assert.equal(cor('Hugo'), '#7D8A84', 'uma dupla não é grupo');
  assert.ok(r.resumo.some((f) => f.startsWith('Ponte:')), r.resumo.join(' | '));
});

test('ligação mínima e recorte temporal filtram', () => {
  const forte = gerarOrbita(base, 'Bia', { modo: 'pessoas', minimo: 2 });
  assert.equal(peso(forte, 'Caio', 'Davi'), undefined);
  const cedo = gerarOrbita(base, 'Bia', { modo: 'pessoas', anoLimite: 2019 });
  assert.deepEqual(cedo.nodes.map((n) => n.id).sort(), ['Ana', 'Bia', 'Caio', 'Gil']);
});

test('temas e trabalhos semelhantes', () => {
  const temas = gerarOrbita(base, 'Bia', { modo: 'temas' });
  assert.equal(peso(temas, 'Bia', 'solo'), 2);
  assert.equal(peso(temas, 'solo', 'água'), 1);
  const semelhantes = gerarOrbita(base, 'A1', { modo: 'trabalhos' });
  assert.equal(semelhantes.nodes[0].tipo, 'Documento');
  assert.equal(peso(semelhantes, 'A1', 'A2'), 5, 'Ana, Caio, Gil, Bia e solo');
  assert.equal(gerarOrbita(base, 'ninguém', { modo: 'pessoas' }).nodes.length, 0);
});

test('a caixa do desenho é o círculo inteiro, mesmo com um vizinho só', () => {
  const r = gerarOrbita([doc({ autores: ['Ana'], orientador: 'Bia' })], 'Bia', { modo: 'pessoas', anoLimite: 2030, minimo: 1 });
  const serie = (opcaoOrbitaRadial(r, 'Bia').series as { data: { x: number; y: number }[] }[])[0];
  const xs = serie.data.map((d) => d.x), ys = serie.data.map((d) => d.y);
  assert.equal(Math.max(...xs) - Math.min(...xs), 200);
  assert.equal(Math.max(...ys) - Math.min(...ys), 200);
});
