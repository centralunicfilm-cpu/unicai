import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import UnicCodeGate from "@/components/UnicCodeGate";
import { listUnicFailures, subscribeUnicCode, unicCode, type UnicFailure } from "@/lib/unicAI";

// Motivo técnico de cada geração que falhou (últimos 30 dias).
export default function UnicFailures() {
  const [items, setItems] = useState<UnicFailure[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!unicCode()) return;
    setLoading(true);
    setError("");
    try {
      setItems(await listUnicFailures());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar as falhas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeUnicCode(() => void load());
  }, [load]);

  return (
    <div className="bg-white/5 backdrop-blur-3xl border border-white/10 rounded-[32px] p-6 md:p-8 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-white tracking-widest uppercase italic">Falhas da UNIC AI</h2>
          <p className="text-white/40 text-xs mt-1">Últimas 100, guardadas por 30 dias. O código é o mesmo da mensagem de erro.</p>
        </div>
        <button onClick={load} disabled={loading} aria-label="Atualizar falhas" className="p-2.5 rounded-xl bg-white/5 text-white/60 hover:text-white disabled:opacity-40">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
      <UnicCodeGate />
      {error && <p className="text-sm text-red-400">{error}</p>}
      {items?.length === 0 && <p className="text-sm text-white/40">Nenhuma falha registrada.</p>}
      {!!items?.length && (
        <ul className="max-h-96 overflow-y-auto divide-y divide-white/5">
          {items.map((f) => (
            <li key={`${f.codigo}-${f.etapa}`} className="py-3 space-y-1">
              <p className="text-xs text-white/50">
                {new Date(f.quando).toLocaleString("pt-BR")} · <span className="text-orange">{f.modelo || "modelo não registrado"}</span> · {f.etapa} · {f.segundos}s · código {f.codigo}
              </p>
              <p className="text-sm text-white/90 break-words">{f.motivo}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
