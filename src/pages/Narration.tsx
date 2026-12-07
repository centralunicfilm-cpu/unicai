import { useState } from "react";
import { Mic, Loader2, Download, Upload, Wand2 } from "lucide-react";
import { toast } from "sonner";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { useAuth } from "@/contexts/AuthContext";
import { recordHistory } from "@/lib/history";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import { narrateWithVoice } from "@/lib/unicAI";

const MAX_TEXT = 700;
const labelClass = "block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-2 uppercase";

export default function Narration() {
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!text.trim() || !voiceFile || loading) return;
    setLoading(true);
    setAudioUrl(null);
    try {
      const url = await narrateWithVoice(text.trim(), voiceFile);
      setAudioUrl(url);
      recordHistory(user?.id, { type: "narration", url, prompt: text.trim(), engine: "Narração" });
      toast.success("Narração pronta!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar a narração.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolPageLayout icon={Mic} title="NARRAÇÃO COM IA" subtitle="Envie um áudio com a voz e a IA lê o seu texto com ela" badge="IA">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-6xl">
        <div className="space-y-6">
          <div>
            <label htmlFor="narration-text" className={labelClass}>Texto para narrar</label>
            <textarea
              id="narration-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_TEXT}
              placeholder="Cole aqui o texto que deseja narrar..."
              rows={7}
              className="w-full bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl px-4 py-3 text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-dim))] resize-none input-glow focus:outline-none transition-all"
            />
            <p className="text-xs text-[hsl(var(--text-dim))] mt-1">{text.length} de {MAX_TEXT} caracteres</p>
          </div>

          <div>
            <span className={labelClass}>Voz</span>
            <label className="flex items-center gap-4 rounded-xl border border-dashed border-orange/40 bg-orange/5 p-4 cursor-pointer">
              <Upload className="w-5 h-5 shrink-0 text-orange" />
              <span className="min-w-0">
                <span className="block truncate text-sm text-[hsl(var(--text-primary))]">{voiceFile ? voiceFile.name : "Escolher áudio com a voz"}</span>
                <span className="block mt-1 text-xs text-[hsl(var(--text-dim))]">De 4 a 30 segundos de fala, sem música. Use só vozes com autorização.</span>
              </span>
              <input type="file" accept="audio/*" className="sr-only" onChange={(e) => setVoiceFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>

          <UnicCodeGate />

          <button
            onClick={handleGenerate}
            disabled={loading || !text.trim() || !voiceFile}
            className="w-full py-4 rounded-xl font-display text-xl tracking-widest text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <><Loader2 className="w-5 h-5 animate-spin" />GERANDO ÁUDIO...</> : <><Wand2 className="w-5 h-5" />GERAR NARRAÇÃO</>}
          </button>
        </div>

        <div>
          <span className={labelClass}>Resultado</span>
          <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6 min-h-64 flex flex-col items-center justify-center gap-4">
            {audioUrl ? (
              <>
                <audio src={audioUrl} controls className="w-full" />
                <button onClick={() => downloadOriginalMedia(audioUrl, "narracao-unicfilm.mp3")} className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-orange/30 text-sm text-orange">
                  <Download className="w-4 h-4" /> Baixar áudio
                </button>
              </>
            ) : (
              <div className="flex flex-col items-center gap-3 text-[hsl(var(--text-dim))]">
                {loading ? <Loader2 className="w-12 h-12 animate-spin text-orange" /> : <Mic className="w-14 h-14 opacity-15" />}
                <p className="text-sm">{loading ? "Gerando a narração..." : "O áudio gerado aparecerá aqui"}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolPageLayout>
  );
}
