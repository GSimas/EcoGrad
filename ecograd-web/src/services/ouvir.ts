import { trechosParaFala } from '@/lib/texto-falado';

/** Leitura em voz alta pela voz do próprio navegador: sem serviço de fora e sem custo. */
export const podeOuvir = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// Guardadas aqui enquanto falam: sem referência, o Chrome recolhe a fala e o aviso de fim nunca chega.
let falas: SpeechSynthesisUtterance[] = [];

/**
 * Lê o texto e devolve como parar. Uma leitura nova encerra a anterior, e cada uma avisa o próprio fim.
 * `muda`: acabou sem ter começado a falar, que é como se comporta um navegador sem voz de verdade.
 */
export function ouvir(texto: string, aoTerminar: (muda: boolean) => void): () => void {
  const voz = window.speechSynthesis;
  voz.cancel();
  const vozes = voz.getVoices().filter((v) => /^pt/i.test(v.lang));
  // Primeiro as vozes instaladas: as remotas mandam o texto para o servidor de quem fez o navegador.
  const nota = (v: SpeechSynthesisVoice) => (v.localService ? 2 : 0) + (/^pt[-_]br/i.test(v.lang) ? 1 : 0);
  const escolhida = [...vozes].sort((a, b) => nota(b) - nota(a))[0];
  let acabou = false;
  let falou = false;
  const fim = (parada = false) => { if (!acabou) { acabou = true; aoTerminar(!falou && !parada); } };
  const minhas = trechosParaFala(texto).map((trecho) => {
    const fala = new SpeechSynthesisUtterance(trecho);
    fala.lang = escolhida?.lang ?? 'pt-BR';
    if (escolhida) fala.voice = escolhida;
    fala.onstart = () => { falou = true; };
    fala.onerror = (e) => fim(e.error === 'canceled' || e.error === 'interrupted');
    return fala;
  });
  if (!minhas.length) { fim(true); return () => {}; }
  minhas[minhas.length - 1].onend = () => fim();
  falas = minhas;
  minhas.forEach((f) => voz.speak(f));
  return () => { if (acabou) return; fim(true); if (falas === minhas) voz.cancel(); };
}
