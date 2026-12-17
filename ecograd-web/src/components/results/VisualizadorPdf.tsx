import { useEffect, useMemo, useState } from 'react';
import { useAbaAtiva } from '@/components/layout/TrilhoDeAbas';
import * as Dialog from '@radix-ui/react-dialog';
import { Download, ExternalLink, FileText, X } from 'lucide-react';
import { enderecoDeDownload, pdfsDoTrabalho, podeEmbutirPdf, tamanhoLegivel, type PdfDoTrabalho } from '@/lib/pdf';
import type { Documento } from '@/types';

const combinaMedia = (consulta: string) =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(consulta).matches;

/**
 * Abre o PDF do trabalho sem sair do Sabemos.
 *
 * O arquivo vem do repositório da UFSC, direto para o navegador de quem lê:
 * nada é copiado ou guardado aqui. O único caminho que passa pelo Sabemos é o
 * "Baixar PDF": o repositório não deixa outro site pedir o download, e a função
 * `pdf-download` repassa o arquivo em fluxo, sem guardar. Quando o item tem mais de um PDF,
 * a escolha é de quem lê — o metadado não diz qual é o trabalho e qual é a ata
 * de defesa ou a prancha.
 */
/** `compacto`: no cartão de trabalho, só "PDF" e o tamanho, para caber lado a lado com os outros botões. */
export function VerPdf({ doc, compacto = false }: { doc: Documento; compacto?: boolean }) {
  const pdfs = useMemo(() => pdfsDoTrabalho(doc), [doc]);
  const [aberto, setAberto] = useState(false);
  const [escolhido, setEscolhido] = useState(0);
  if (!pdfs.length) return null;

  const atual = pdfs[Math.min(escolhido, pdfs.length - 1)];
  const unico = pdfs.length === 1;
  const tamanho = unico ? tamanhoLegivel(atual.arquivo.b) : '';
  // A aba continua montada no trilho: ao sair da tela, a janela dela fecha.
  const abaAtiva = useAbaAtiva();
  useEffect(() => { if (!abaAtiva) setAberto(false); }, [abaAtiva]);
  const embutir = podeEmbutirPdf(combinaMedia);

  return (
    <Dialog.Root open={aberto} onOpenChange={(v) => { setAberto(v); if (v) setEscolhido(0); }}>
      {/* Compacto, o tamanho sai do rótulo (fica na dica e no leitor de tela): com ele, o
          botão quebrava em três linhas ao lado de "Detalhes" e "Fonte". */}
      <Dialog.Trigger className={`btn min-h-11 text-eco-accent${compacto ? ' flex-1 px-2.5' : ''}`} title={compacto && tamanho ? `Ver PDF · ${tamanho}` : undefined}>
        <FileText size={15} aria-hidden className={compacto ? 'shrink-0' : 'mr-1.5 inline-block align-text-bottom'} />
        {compacto ? <span className="whitespace-nowrap">PDF</span> : <>Ver PDF{tamanho && ` · ${tamanho}`}</>}
        <span className="sr-only">{compacto && tamanho ? ` · ${tamanho}` : ''}: {doc.titulo}</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="eco-dialog-overlay fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" />
        <Dialog.Content
          aria-modal="true"
          className="eco-dialog-content fixed left-1/2 top-1/2 z-50 flex h-[92dvh] w-[min(64rem,96vw)]
            -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl
            border border-eco-border bg-eco-panel shadow-2xl shadow-black/60 focus:outline-none"
        >
          <header className="flex items-start gap-3 border-b border-eco-border p-3 sm:p-4">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent">
              <FileText size={18} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="line-clamp-2 text-sm font-semibold text-slate-100">
                {doc.titulo || 'Trabalho sem título'}
              </Dialog.Title>
              <Dialog.Description className="text-xs text-slate-400">
                Arquivo servido pelo Repositório Institucional da UFSC. O Sabemos não hospeda o documento;
                o acesso, quando restrito, continua sendo decidido lá.
              </Dialog.Description>
            </div>
            {/* O repositório só exibe PDFs de até 8 MB e não deixa outro site pedir o download: o botão passa pela
                função `pdf-download`, que repassa o arquivo com a ordem de baixar (pedido do dono). No celular,
                só o ícone, para o título ainda caber. */}
            <a
              className="btn min-h-11 min-w-11 shrink-0 text-eco-accent"
              href={enderecoDeDownload(atual.url)}
              download={atual.arquivo.n}
              aria-label={`Baixar PDF${atual.arquivo.b ? ` · ${tamanhoLegivel(atual.arquivo.b)}` : ''}`}
              title={`Baixar ${atual.arquivo.n}`}
            >
              <Download size={15} aria-hidden className="inline-block shrink-0 align-text-bottom sm:mr-1.5" />
              <span className="hidden sm:inline">Baixar PDF</span>
            </a>
            <a
              className="btn min-h-11 shrink-0 text-eco-accent"
              href={atual.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={15} aria-hidden className="mr-1.5 inline-block align-text-bottom" />
              Nova aba
            </a>
            <Dialog.Close
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/5 hover:text-slate-200"
              aria-label="Fechar o PDF"
            >
              <X size={18} aria-hidden />
            </Dialog.Close>
          </header>

          {pdfs.length > 1 && (
            <div className="space-y-2 border-b border-eco-border p-3 sm:p-4">
              <p className="text-xs text-slate-400">
                Este registro tem {pdfs.length} arquivos no repositório. Qual deles é o trabalho, e qual é
                ata de defesa ou prancha, o metadado não informa.
              </p>
              <div role="group" aria-label="Arquivos deste registro" className="flex flex-wrap gap-2">
                {pdfs.map((pdf, i) => (
                  <button
                    key={`${pdf.arquivo.s}-${pdf.arquivo.n}`}
                    type="button"
                    className="btn min-h-11 max-w-full"
                    aria-pressed={i === escolhido}
                    onClick={() => setEscolhido(i)}
                  >
                    <span className="block truncate text-xs">{pdf.rotulo}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!embutir ? (
            <EmNovaAba pdf={atual} motivo="Neste navegador o PDF não abre dentro da página. Ele abre no visualizador do seu aparelho." />
          ) : !atual.exibivel ? (
            <EmNovaAba
              pdf={atual}
              motivo="O repositório envia arquivos acima de 8 MB como download, e não para exibir — é uma configuração do servidor da UFSC. Este abre no visualizador do seu computador."
            />
          ) : (
            <iframe
              // `key` força o iframe a recarregar ao trocar de arquivo: sem ele o
              // navegador mantém o PDF anterior no visualizador nativo.
              key={atual.url}
              src={atual.url}
              title={`PDF: ${atual.arquivo.n}`}
              className="min-h-0 flex-1 bg-white"
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * O que aparece no lugar do PDF quando ele não abre embutido — em navegador de
 * celular, ou quando o repositório manda o arquivo como download. Não é um erro a
 * esconder: é o caminho que funciona ali, dito com todas as letras, em vez de um
 * quadro branco que não explica nada.
 */
function EmNovaAba({ pdf, motivo }: { pdf: PdfDoTrabalho; motivo: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <FileText size={40} aria-hidden className="text-eco-accent" />
      <p className="max-w-prose text-sm text-slate-200">{motivo}</p>
      <a className="btn btn-primary min-h-11" href={pdf.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={15} aria-hidden className="mr-1.5 inline-block align-text-bottom" />
        Abrir {pdf.arquivo.n}
      </a>
      {pdf.arquivo.b ? <p className="text-xs text-slate-400">{tamanhoLegivel(pdf.arquivo.b)}</p> : null}
    </div>
  );
}
