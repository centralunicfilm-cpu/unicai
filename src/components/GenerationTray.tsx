import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, Loader2, X } from "lucide-react";
import { useProgress } from "@/components/GenerationProgress";
import { useAuth } from "@/contexts/AuthContext";
import { dismissGeneration, GENERATION_ROUTES, useGenerations, type Generation } from "@/lib/generations";
import { HISTORY_TYPES } from "@/lib/history";

function Row({ item }: { item: Generation }) {
  const { percent, label } = useProgress(item);
  const failed = item.state === "failed";
  return (
    <li className="space-y-1.5 px-4 py-3">
      <div className="flex items-center gap-2 text-xs">
        <Link to={GENERATION_ROUTES[item.type]?.path ?? "/history"} className="min-w-0 flex-1 truncate text-white/80 hover:text-orange">
          {HISTORY_TYPES[item.type]}: {item.prompt || item.engine}
        </Link>
        {item.state === "running" && <span className="shrink-0 font-bold tabular-nums text-orange">{percent}%</span>}
        {failed && (
          <button type="button" onClick={() => dismissGeneration(item.id)} className="shrink-0 p-1 text-white/40 hover:text-white" aria-label="Fechar aviso">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {!failed && (
        <div className="h-1 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full bg-orange transition-all duration-300 ${item.state === "running" ? "" : "animate-pulse opacity-40"}`} style={{ width: item.state === "running" ? `${Math.max(percent, 2)}%` : "100%" }} />
        </div>
      )}
      <p className={`text-[11px] ${failed ? "text-destructive" : "text-white/40"}`}>{failed ? item.error : label}</p>
    </li>
  );
}

/** Gerações em andamento, visíveis em qualquer página. */
export default function GenerationTray() {
  const { user } = useAuth();
  const [open, setOpen] = useState(true);
  const items = useGenerations().filter((item) => item.userId === user?.id);
  if (!items.length) return null;
  const active = items.filter((item) => item.state !== "failed").length;

  return (
    <aside aria-label="Gerações em andamento" className="fixed bottom-6 left-6 z-[55] w-72 max-w-[calc(100vw-8.5rem)] overflow-hidden rounded-2xl border border-white/10 bg-[#141416]/95 shadow-2xl backdrop-blur">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-xs font-bold text-white">
        {active > 0 && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange" />}
        <span className="flex-1 text-left">{active > 0 ? `${active} em andamento` : "Não foi possível gerar"}</span>
        {open ? <ChevronDown className="h-4 w-4 text-white/40" /> : <ChevronUp className="h-4 w-4 text-white/40" />}
      </button>
      {open && <ul className="max-h-64 divide-y divide-white/5 overflow-y-auto border-t border-white/5">{items.map((item) => <Row key={item.id} item={item} />)}</ul>}
    </aside>
  );
}
