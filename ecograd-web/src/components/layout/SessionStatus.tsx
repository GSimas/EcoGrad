import { useRecovery } from '@/services/session';

/**
 * A sessão salva sozinha: o painel fixo de "Sessão salva às…" saiu da tela.
 * Fica só o que o usuário precisa ver quando acontece — a mensagem de
 * recuperação e a falha de armazenamento.
 */
export function SessionStatus() {
  const { message, error } = useRecovery();
  if (!message && !error) return null;
  return <section aria-label="Recuperação da sessão" className="mx-3 mt-2 space-y-1 text-xs">
    {message && <p role="status" className="text-slate-300">{message}</p>}
    {error && <p role="alert" className="text-amber-200">{error}</p>}
  </section>;
}
