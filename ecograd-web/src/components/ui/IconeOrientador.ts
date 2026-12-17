import { createLucideIcon } from 'lucide-react';

/** Orientador: pessoa diante do quadro (pedido do dono). O Lucide só tem o quadro vazio; este segue o mesmo traço. */
export const IconeOrientador = createLucideIcon('IconeOrientador', [
  ['path', { d: 'M5 3h15a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4', key: 'quadro' }],
  ['path', { d: 'M14 8h4', key: 'linha' }],
  ['circle', { cx: '7', cy: '11', r: '3', key: 'cabeca' }],
  ['path', { d: 'M2 21v-.5a5 5 0 0 1 10 0v.5', key: 'corpo' }],
]);
