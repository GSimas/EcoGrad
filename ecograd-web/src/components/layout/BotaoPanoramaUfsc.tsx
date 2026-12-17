import { Suspense, useState } from 'react';
import { Landmark } from 'lucide-react';
import { Janela } from './Janela';
import { LimiteDeErro } from '@/components/ui/LimiteDeErro';
import { preguicoso } from '@/lib/preguicoso';

// O panorama traz gráficos, o catálogo CAPES e as tabelas do acervo: só vem
// quando alguém aponta para o botão ou o abre.
const PANORAMA = preguicoso(() => import('@/components/dashboard/PanoramaUfsc').then((m) => m.PanoramaUfsc));

/**
 * Abre o Panorama UFSC.
 *
 * Mora em arquivo próprio porque tem dois lugares: a navegação do painel lateral
 * e os atalhos da apresentação. Deixá-lo em `Sidebar` fazia os dois se importarem
 * em círculo.
 */
export function BotaoPanoramaUfsc({ compacto = false, className, desabilitado = false }: {
  compacto?: boolean;
  /** Quando dado, veste o botão como chip da apresentação em vez de item da lateral. */
  className?: string;
  desabilitado?: boolean;
}) {
  // Controlada porque abrir um item do panorama navega para a análise: sem fechar,
  // o diálogo ficaria por cima do que o usuário acabou de pedir para ver.
  const [aberta, setAberta] = useState(false);
  return <Janela aberta={aberta} onOpenChange={setAberta} titulo="Panorama UFSC completo" descricao="O acervo inteiro em números e os programas de pós-graduação reconhecidos pela CAPES — independentes das coleções da sua análise." larga
    trigger={<button type="button" className={className ?? 'btn min-h-11'} disabled={desabilitado} aria-label="Abrir Panorama UFSC completo" title="Panorama UFSC completo"
      onPointerEnter={PANORAMA.precarregar} onFocus={PANORAMA.precarregar}>
      <Landmark size={className ? 14 : 18} className="shrink-0" aria-hidden />{compacto ? <span className="eco-menu-rotulo">Panorama UFSC completo</span> : <span className="eco-chip-rotulo">Panorama UFSC completo</span>}
    </button>}>
    <LimiteDeErro rotulo="o Panorama UFSC completo" aoTentarDeNovo={PANORAMA.renovar}>
      <Suspense fallback={<p role="status" className="text-sm text-slate-400">Abrindo o Panorama UFSC completo…</p>}>
        <PANORAMA.Componente aoNavegar={() => setAberta(false)} />
      </Suspense>
    </LimiteDeErro>
  </Janela>;
}
