import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { Progress } from "@/components/ui/progress";
import { getUnicUsage, subscribeUnicCode, unicCode, type UnicUsage } from "@/lib/unicAI";

const labels: Record<UnicUsage["tipo"], string> = { imagem: "Imagens", gpt: "GPT Image 2.6 (cobrado por imagem)", video: "Vídeos", audio: "Áudios", texto: "Transcrições" };

export default function MyPlan() {
  const [usage, setUsage] = useState<UnicUsage[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () => {
      setError("");
      if (!unicCode()) return setUsage([]);
      getUnicUsage().then(setUsage, (e) => setError(e instanceof Error ? e.message : "Não foi possível ver o uso."));
    };
    load();
    return subscribeUnicCode(load);
  }, []);

  return (
    <ToolPageLayout icon={Gauge} title="USO DA EQUIPE" subtitle="O que a equipe toda já gerou hoje na UNIC AI">
      <div className="mx-auto max-w-2xl space-y-6">
        <UnicCodeGate />
        {error && <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        {usage.map((item) => (
          <div key={item.tipo} className="space-y-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--surface))] p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-[hsl(var(--text-primary))]">{labels[item.tipo]}</span>
              <span className="text-[hsl(var(--text-secondary))]">{item.usados} de {item.limite}</span>
            </div>
            <Progress value={Math.min(100, (item.usados / item.limite) * 100)} className="h-2 bg-white/5" />
          </div>
        ))}
        {usage.length > 0 && <p className="text-xs text-[hsl(var(--text-dim))]">A contagem zera à meia-noite, no horário de Brasília.</p>}
      </div>
    </ToolPageLayout>
  );
}
