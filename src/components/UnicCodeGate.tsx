import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { subscribeUnicCode, unicCode, unicLogin } from "@/lib/unicAI";

// Pede a senha da equipe da UNIC AI uma vez por navegador.
export default function UnicCodeGate() {
  const [unlocked, setUnlocked] = useState(() => !!unicCode());
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeUnicCode(() => setUnlocked(!!unicCode())), []);

  if (unlocked) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    try {
      await unicLogin(code.trim());
      setCode("");
      toast.success("UNIC AI liberada!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-orange/30 bg-orange/5 p-4 space-y-3">
      <label htmlFor="unic-code" className="flex items-center gap-2 text-orange text-[11px] font-bold tracking-wide uppercase">
        <KeyRound className="w-4 h-4 shrink-0" />
        UNIC AI — digite a senha da equipe (só na 1ª vez)
      </label>
      <div className="flex gap-2">
        <input
          id="unic-code"
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Senha da equipe"
          autoComplete="current-password"
          className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-orange transition-all"
        />
        <button
          type="submit"
          disabled={busy || !code.trim()}
          className="px-4 py-2.5 rounded-xl bg-orange text-white text-[10px] font-bold tracking-widest uppercase hover:brightness-110 transition-all disabled:opacity-40 shrink-0 flex items-center gap-2"
        >
          {busy && <Loader2 className="w-3 h-3 animate-spin" />}
          Entrar
        </button>
      </div>
    </form>
  );
}
