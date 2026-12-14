import { useShallow } from 'zustand/react/shallow';
import { navigatePage, useNavigation } from '@/services/navigation';

/**
 * O painel de Voltar/Avançar/histórico saiu da tela: o Voltar e o Avançar do
 * navegador percorrem o mesmo histórico. Ficam só os avisos de navegação.
 */
export function NavigationHistory() {
  const { notice, storageError } = useNavigation(useShallow((s) => ({ notice: s.notice, storageError: s.storageError })));
  if (!notice && !storageError) return null;
  return <div className="mx-3 mb-3 space-y-1 text-xs">
    {notice && <p role="status" className="text-amber-200">{notice}</p>}
    {storageError && <p role="status" className="text-amber-200">{storageError}</p>}
  </div>;
}
export function UnknownPage() {
  return <section className="space-y-3 p-6">
    <h1 className="text-2xl font-bold">Página não encontrada</h1>
    <p>Este endereço não corresponde a uma página do Sabemos. Sua sessão permanece disponível.</p>
    <button type="button" className="btn" onClick={() => navigatePage('dashboard')}>Abrir Dashboard</button>
    <button type="button" className="btn" onClick={() => navigatePage('inicio')}>Ir para o início</button>
  </section>;
}
