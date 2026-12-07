import { useState, useRef } from "react";
import { FileText, Upload, Loader2, Copy } from "lucide-react";
import { toast } from "sonner";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { transcribe } from "@/lib/unicAI";
import { useAuth } from "@/contexts/AuthContext";
import { recordHistory } from "@/lib/history";

const languageCodes: Record<string, string> = { "Português (BR)": "pt", "Inglês": "en", "Espanhol": "es", "Francês": "fr" };
const languages = Object.keys(languageCodes);

export default function Transcription() {
  const { user } = useAuth();
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("Português (BR)");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (loading) return;
    setAudioFile(file);
    setResult("");
  };

  const handleTranscribe = async () => {
    if (!audioFile || loading) return;
    setLoading(true);
    setResult("");
    try {
      const { text, url } = await transcribe(audioFile, languageCodes[language]);
      if (!text) throw new Error("Nenhuma fala foi encontrada no arquivo.");
      setResult(text);
      recordHistory(user?.id, { type: "transcription", url, prompt: audioFile.name, engine: "Transcrição" });
      toast.success("Transcrição pronta!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível transcrever.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolPageLayout
      icon={FileText}
      title="TRANSCRIÇÃO DE ÁUDIO"
      subtitle="Converta áudio e vídeo em texto com reconhecimento de fala por IA"
      badge="IA"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-5xl animate-fade-in-up">
        <div className="space-y-6">
          <div>
            <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-2 uppercase">
              Arquivo de Áudio / Vídeo
            </label>
            <div
              onClick={() => inputRef.current?.click()}
              className="border-2 border-dashed border-[hsl(var(--border))] hover:border-orange rounded-xl p-10 flex flex-col items-center gap-4 cursor-pointer transition-all hover:bg-[hsl(var(--orange)/0.04)] group"
            >
              <div className="w-14 h-14 rounded-xl bg-[hsl(var(--orange)/0.1)] flex items-center justify-center group-hover:bg-[hsl(var(--orange)/0.15)] transition-colors">
                <Upload className="w-7 h-7 text-orange" />
              </div>
              <div className="text-center">
                <p className="text-sm text-[hsl(var(--text-primary))] font-medium">
                  {audioFile ? audioFile.name : "Clique para selecionar"}
                </p>
                <p className="text-xs text-[hsl(var(--text-dim))] mt-1">MP3, MP4, WAV, M4A, WEBM • de 5 s a 1 hora, até 95 MB</p>
              </div>
              <input ref={inputRef} type="file" accept="audio/*,video/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-2 uppercase">Idioma</label>
            <div className="flex flex-wrap gap-2">
              {languages.map((l) => (
                <button key={l} onClick={() => setLanguage(l)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all btn-glow ${language === l ? "bg-orange text-[hsl(var(--primary-foreground))]" : "bg-[hsl(var(--surface))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))] hover:border-orange hover:text-orange"}`}>{l}</button>
              ))}
            </div>
          </div>

          <UnicCodeGate />

          <button
            onClick={handleTranscribe}
            disabled={!audioFile || loading}
            className="w-full py-4 rounded-xl font-display text-xl tracking-widest text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <><Loader2 className="w-5 h-5 animate-spin" />TRANSCREVENDO...</> : <><FileText className="w-5 h-5" />TRANSCREVER</>}
          </button>

        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] uppercase">Transcrição</label>
            {result && (
              <button onClick={() => navigator.clipboard.writeText(result)} className="flex items-center gap-1.5 text-xs text-orange btn-glow px-3 py-1 rounded-lg border border-[hsl(var(--orange)/0.3)]">
                <Copy className="w-3 h-3" />Copiar
              </button>
            )}
          </div>
          <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-5 min-h-80 max-h-[500px] overflow-y-auto">
            {result ? (
              <p className="text-sm text-[hsl(var(--text-primary))] leading-relaxed whitespace-pre-wrap">{result}</p>
            ) : (
              <div className="flex flex-col items-center justify-center h-64 gap-3 text-[hsl(var(--text-dim))]">
                <FileText className="w-12 h-12 opacity-20" />
                <p className="text-sm">A transcrição aparecerá aqui</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolPageLayout>
  );
}
