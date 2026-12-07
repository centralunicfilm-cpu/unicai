import { useState, useRef } from "react";
import { Scissors, Upload, Download, ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import ToolPageLayout from "@/components/ToolPageLayout";
import UnicCodeGate from "@/components/UnicCodeGate";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import { removeBackground } from "@/lib/unicAI";
import { useAuth } from "@/contexts/AuthContext";
import { recordHistory } from "@/lib/history";

export default function BgRemover() {
  const { user } = useAuth();
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (loading) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast.error("Use uma imagem PNG, JPG ou WEBP.");
      return;
    }
    setResult(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => setPreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleRemove = async () => {
    if (!preview || loading) return;
    setLoading(true);
    setResult(null);
    try {
      const url = await removeBackground(preview);
      setResult(url);
      recordHistory(user?.id, { type: "background", url, prompt: fileName, engine: "Remover fundo" });
      toast.success("Fundo removido!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível remover o fundo.");
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <ToolPageLayout
      icon={Scissors}
      title="REMOVER FUNDO"
      subtitle="Remova fundos de imagens automaticamente com precisão profissional"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-5xl animate-fade-in-up">
        {/* Upload */}
        <div className="space-y-6">
          <div>
            <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-2 uppercase">
              Imagem de Entrada
            </label>
            <div
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              onClick={() => inputRef.current?.click()}
              className="border-2 border-dashed border-[hsl(var(--border))] hover:border-orange rounded-xl p-10 flex flex-col items-center gap-4 cursor-pointer transition-all hover:bg-[hsl(var(--orange)/0.04)] group"
            >
              <div className="w-14 h-14 rounded-xl bg-[hsl(var(--orange)/0.1)] flex items-center justify-center group-hover:bg-[hsl(var(--orange)/0.15)] transition-colors">
                <Upload className="w-7 h-7 text-orange" />
              </div>
              <div className="text-center">
                <p className="text-sm text-[hsl(var(--text-primary))] font-medium">Arraste sua imagem aqui</p>
                <p className="text-xs text-[hsl(var(--text-dim))] mt-1">ou clique para selecionar • PNG, JPG, WEBP</p>
              </div>
              <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
            </div>
          </div>

          {preview && (
            <div>
              <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-2 uppercase">Original</label>
              <div className="bg-[hsl(var(--surface))] rounded-xl overflow-hidden aspect-video flex items-center justify-center border border-[hsl(var(--border))]">
                <img src={preview} alt="Original" className="max-w-full max-h-full object-contain" />
              </div>
              <p className="text-xs text-[hsl(var(--text-dim))] mt-2">{fileName}</p>
            </div>
          )}

          <UnicCodeGate />

          <button
            onClick={handleRemove}
            disabled={!preview || loading}
            className="w-full py-4 rounded-xl font-display text-xl tracking-widest text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Scissors className="w-5 h-5" />}
            {loading ? "REMOVENDO..." : "REMOVER FUNDO"}
          </button>
        </div>

        {/* Result */}
        <div className="space-y-4">
          <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-2 uppercase">Resultado</label>
          <div
            className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl aspect-video flex items-center justify-center overflow-hidden"
            style={{
              backgroundImage: preview
                ? "repeating-conic-gradient(hsl(0 0% 10%) 0% 25%, hsl(0 0% 14%) 0% 50%)"
                : "none",
              backgroundSize: "20px 20px",
            }}
          >
            {result ? (
              <img src={result} alt="Imagem sem fundo" className="max-w-full max-h-full object-contain" />
            ) : (
              <div className="flex flex-col items-center gap-3 text-[hsl(var(--text-dim))]">
                {loading ? <Loader2 className="w-12 h-12 animate-spin text-orange" /> : <ImageIcon className="w-12 h-12 opacity-20" />}
                <p className="text-sm">{loading ? "Removendo o fundo..." : "Imagem sem fundo aparecerá aqui"}</p>
              </div>
            )}
          </div>

          <button
            onClick={() => result && downloadOriginalMedia(result, "unicfilm-sem-fundo.png")}
            disabled={!result}
            className="w-full py-3 rounded-xl border border-[hsl(var(--orange)/0.3)] text-orange text-sm font-semibold tracking-wider flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />BAIXAR SEM FUNDO
          </button>
        </div>
      </div>
    </ToolPageLayout>
  );
}
