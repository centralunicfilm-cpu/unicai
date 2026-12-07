import { useState } from "react";
import { Clock } from "lucide-react";
import HistoryList from "@/components/HistoryList";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { useAuth } from "@/contexts/AuthContext";
import { HISTORY_TYPES, type HistoryType } from "@/lib/history";

const allTypes = Object.keys(HISTORY_TYPES) as HistoryType[];

export default function MySpace() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<HistoryType | null>(null);

  return (
    <ToolPageLayout icon={Clock} title="HISTÓRICO" subtitle="Tudo que você gerou, em qualquer computador">
      <div className="mx-auto max-w-6xl space-y-6">
        <UnicCodeGate />
        <p className="text-xs text-[hsl(var(--text-dim))]">Para ver este histórico em outro computador, crie a conta lá com o mesmo e-mail ({user?.email}) e digite a senha da equipe.</p>
        <div className="flex flex-wrap gap-2">
          {[null, ...allTypes].map((type) => (
            <button
              key={type ?? "all"}
              onClick={() => setFilter(type)}
              aria-pressed={filter === type}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${filter === type ? "bg-orange text-[hsl(var(--primary-foreground))]" : "border border-[hsl(var(--border))] bg-[hsl(var(--surface))] text-[hsl(var(--text-secondary))] hover:border-orange hover:text-orange"}`}
            >
              {type ? HISTORY_TYPES[type] : "Todos"}
            </button>
          ))}
        </div>
        <HistoryList types={filter ? [filter] : allTypes} />
      </div>
    </ToolPageLayout>
  );
}
