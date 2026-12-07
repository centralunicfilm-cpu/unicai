import { useState } from "react";
import { AudioLines, Download, Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import GenerationProgress from "@/components/GenerationProgress";
import HistoryList from "@/components/HistoryList";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { useAuth } from "@/contexts/AuthContext";
import { useToolGenerations } from "@/hooks/useToolGenerations";
import { startGeneration } from "@/lib/generations";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import { soundRequest } from "@/lib/unicAI";

const labelClass = "block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase";
const ideas = ["Trovão com chuva forte", "Plateia gritando e aplaudindo em show", "Whoosh rápido de transição", "Porta de madeira rangendo", "Motor de moto passando"];

export default function SoundEffects() {
  const { user } = useAuth();
  const [prompt, setPrompt] = useState("");
  const [duration, setDuration] = useState(8);
  const [result, setResult] = useState<string | null>(null);
  const { active, sending } = useToolGenerations("sfx", (item) => item.url && setResult(item.url));

  const handleGenerate = () => {
    if (!user || !prompt.trim()) return;
    try {
      startGeneration({ userId: user.id, type: "sfx", prompt: prompt.trim(), engine: `Efeito sonoro · ${duration}s`, request: soundRequest(prompt.trim(), duration) });
      setResult(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar.");
    }
  };

  return (
    <ToolPageLayout icon={AudioLines} title="EFEITOS SONOROS" subtitle="Descreva o som e a IA cria o efeito para o seu vídeo" badge="IA">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-6 min-w-0">
            <div>
              <label htmlFor="sfx-prompt" className={labelClass}>Que som você quer?</label>
              <textarea
                id="sfx-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={1000}
                rows={4}
                placeholder="Ex.: trovão forte ao longe, seguido de chuva caindo no telhado"
                className="w-full bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl px-5 py-4 text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-dim))] resize-none input-glow focus:outline-none transition-all"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {ideas.map((idea) => (
                  <button key={idea} type="button" onClick={() => setPrompt(idea)} className="px-3 py-1.5 rounded-xl text-xs bg-white/5 text-white/50 hover:text-white transition-colors">
                    {idea}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between">
                <label htmlFor="sfx-duration" className="text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] uppercase">Duração</label>
                <span className="text-sm font-bold text-orange">{duration}s</span>
              </div>
              <input id="sfx-duration" type="range" min={3} max={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))} aria-valuetext={`${duration} segundos`} className="w-full cursor-pointer accent-orange" />
            </div>

            <UnicCodeGate />

            <button
              onClick={handleGenerate}
              disabled={!prompt.trim() || sending}
              className="w-full py-5 rounded-2xl font-display text-xl tracking-[0.15em] uppercase text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
              {sending ? "Enviando..." : "Gerar efeito"}
            </button>
          </div>

          <div className="min-w-0">
            <span className={labelClass}>Resultado</span>
            <div className="relative bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl p-6 min-h-80 flex flex-col items-center justify-center gap-4 overflow-hidden">
              {result ? (
                <>
                  <audio src={result} controls autoPlay className="w-full" />
                  <button onClick={() => downloadOriginalMedia(result, "unicfilm-efeito.mp3")} className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-orange/30 text-sm text-orange">
                    <Download className="w-4 h-4" /> Baixar áudio
                  </button>
                </>
              ) : active[0] ? (
                <GenerationProgress item={active[0]} others={active.length - 1} />
              ) : (
                <div className="flex flex-col items-center gap-3 text-[hsl(var(--text-dim))]">
                  <AudioLines className="w-14 h-14 opacity-15" />
                  <p className="text-sm">O efeito aparecerá aqui</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <section>
          <h2 className={labelClass}>Seus efeitos</h2>
          <HistoryList types={["sfx"]} />
        </section>
      </div>
    </ToolPageLayout>
  );
}
