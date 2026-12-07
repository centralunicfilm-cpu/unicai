import { useState, useRef } from "react";
import { Music, Upload, Loader2, Download } from "lucide-react";
import { toast } from "sonner";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import { isolateVocals, type UnicFile } from "@/lib/unicAI";
import { useAuth } from "@/contexts/AuthContext";
import { recordHistory } from "@/lib/history";

export default function AudioCleaner() {
  const { user } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<UnicFile[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) { setFile(f); setResults([]); }
    e.target.value = "";
  };

  const handleProcess = async () => {
    if (!file || loading) return;
    setLoading(true);
    setResults([]);
    try {
      const files = await isolateVocals(file);
      setResults(files);
      files.forEach((f, i) => recordHistory(user?.id, { type: "audio", url: f.url, prompt: `${f.nome || `Faixa ${i + 1}`} - ${file.name}`, engine: "Separar voz" }));
      toast.success("Áudio separado!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível processar o áudio.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolPageLayout icon={Music} title="LIMPEZA DE ÁUDIO" subtitle="Separe a voz da música e do som de fundo" badge="PRODUÇÃO">
      <div className="max-w-xl space-y-6 animate-fade-in-up">
        {/* Upload zone */}
        <div
          onClick={() => !loading && inputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-all ${file ? "border-orange/50 bg-orange/5" : "border-[hsl(var(--border))] hover:border-orange/40 hover:bg-[hsl(var(--surface))]"}`}
        >
          <input ref={inputRef} type="file" accept="audio/*,video/*" onChange={handleFile} className="hidden" />
          <Upload className={`w-10 h-10 mx-auto mb-3 ${file ? "text-orange" : "text-[hsl(var(--text-dim))]"}`} />
          {file ? (
            <>
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">{file.name}</p>
              <p className="text-xs text-[hsl(var(--text-dim))] mt-1">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
            </>
          ) : (
            <>
              <p className="text-sm text-[hsl(var(--text-secondary))]">Clique para enviar um arquivo de áudio/vídeo</p>
              <p className="text-xs text-[hsl(var(--text-dim))] mt-1">MP3, WAV, MP4, MOV — até 95 MB</p>
            </>
          )}
        </div>

        <UnicCodeGate />

        <button
          onClick={handleProcess}
          disabled={!file || loading}
          className="w-full py-4 rounded-xl font-display text-xl tracking-widest text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? <><Loader2 className="w-5 h-5 animate-spin" />PROCESSANDO...</> : <><Music className="w-5 h-5" />SEPARAR VOZ</>}
        </button>

        {results.map((r, i) => {
          const name = r.nome || (results.length > 1 ? `Faixa ${i + 1}` : "Resultado");
          return (
            <div key={r.url} className="bg-[hsl(var(--surface))] border border-orange/30 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-[hsl(var(--text-primary))]">{name}</p>
                <button
                  onClick={() => downloadOriginalMedia(r.url, `unicfilm-${name.toLowerCase().replace(/\s+/g, "-")}.mp3`)}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-orange text-[hsl(var(--primary-foreground))] text-sm btn-glow"
                >
                  <Download className="w-4 h-4" /> Baixar
                </button>
              </div>
              <audio src={r.url} controls className="w-full" />
            </div>
          );
        })}
      </div>
    </ToolPageLayout>
  );
}
