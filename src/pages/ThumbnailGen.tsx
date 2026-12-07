import { useState } from "react";
import { Paintbrush, Download, Loader2, Wand2 } from "lucide-react";
import ToolPageLayout from "@/components/ToolPageLayout";
import ImageDropZone from "@/components/ImageDropZone";
import UnicCodeGate from "@/components/UnicCodeGate";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import GptEffort from "@/components/GptEffort";
import { generateUnicImage, GPT_ENGINE, type GptEffortLevel, UNIC_IMAGE_HINT, UNIC_IMAGE_MODELS } from "@/lib/unicAI";
import { useAuth } from "@/contexts/AuthContext";
import { recordHistory } from "@/lib/history";
import HistoryList from "@/components/HistoryList";

const platforms = ["YouTube", "Instagram", "TikTok", "LinkedIn", "Podcast"];
const platformRatios: Record<string, string> = { YouTube: "16:9", Instagram: "3:4", TikTok: "9:16", LinkedIn: "16:9", Podcast: "1:1" };
const thumbStyles = ["Dramático", "Minimalista", "Bold Text", "Cinematográfico", "Colorido", "Dark"];

export default function ThumbnailGen() {
  const { user } = useAuth();
  const [engine, setEngine] = useState("FLUX 3 Klein");
  const [effort, setEffort] = useState<GptEffortLevel>("medio");
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState("YouTube");
  const [thumbStyle, setThumbStyle] = useState("Dramático");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reference, setReference] = useState<string | null>(null);
  const ratio = platformRatios[platform];

  const handleGenerate = async () => {
    if (!title.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const { imageUrl } = await generateUnicImage({
        engine,
        effort,
        prompt: `Professional ${platform} thumbnail for a video titled "${title.trim()}". ${thumbStyle} style, bold readable typography with the title text, high contrast, eye-catching composition`,
        style: thumbStyle,
        ratio,
        referenceImages: reference ? [reference] : [],
      });
      setResult(imageUrl);
      recordHistory(user?.id, { type: "thumbnail", url: imageUrl, prompt: title.trim(), engine });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolPageLayout
      icon={Paintbrush}
      title="GERAR THUMBNAIL"
      subtitle="Gere thumbnails de alto impacto para seus conteúdos"
      badge="IA"
    >
      <div className="max-w-6xl mx-auto space-y-8">

        {/* TOP: Reference Image with Drag & Drop */}
        <div className="w-full animate-fade-in-up">
          <ImageDropZone value={reference} onChange={(url) => setReference(url)} height="h-40" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-6 animate-fade-in-up" style={{ animationDelay: "100ms" }}>
            <div>
              <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase">
                Título / Tema do Vídeo
              </label>
              <textarea
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: 10 Segredos de Cinematografia que Ninguém Conta"
                rows={2}
                className="w-full bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl px-6 py-4 text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-dim))] input-glow focus:outline-none transition-all text-lg font-bold leading-tight"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase flex justify-between">
                  <span>Plataforma</span>
                  <span className="text-orange text-[10px] lowercase tracking-normal">{ratio}</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {platforms.map((p) => (
                    <button
                      key={p}
                      onClick={() => setPlatform(p)}
                      className={`px-4 py-2.5 rounded-xl text-[10px] font-bold tracking-widest transition-all uppercase ${platform === p
                        ? "bg-orange text-white shadow-lg shadow-orange/20 border-orange"
                        : "bg-[hsl(var(--surface))] text-[hsl(var(--text-secondary))] border border-white/5 hover:border-orange/30"
                        }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase">Estilo Visual</label>
                <div className="grid grid-cols-2 gap-2">
                  {thumbStyles.map((s) => (
                    <button
                      key={s}
                      onClick={() => setThumbStyle(s)}
                      className={`px-3 py-2.5 rounded-xl text-[10px] font-medium transition-all text-left truncate ${thumbStyle === s
                        ? "bg-white/10 text-white border border-white/20"
                        : "bg-[#0B0B0D] text-[hsl(var(--text-secondary))] border border-white/5 hover:bg-white/5"
                        }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase">Modelo</span>
              <div className="grid grid-cols-2 gap-2">
                {Object.keys(UNIC_IMAGE_MODELS).map((name) => (
                  <button
                    key={name}
                    onClick={() => setEngine(name)}
                    aria-pressed={engine === name}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${engine === name ? "bg-orange text-white" : "bg-[hsl(var(--surface))] text-[hsl(var(--text-secondary))] border border-white/5 hover:border-orange/30"}`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-[hsl(var(--text-dim))]">{UNIC_IMAGE_HINT}</p>
            </div>

            {engine === GPT_ENGINE && <GptEffort value={effort} onChange={setEffort} />}

            <UnicCodeGate />

            <button
              onClick={handleGenerate}
              disabled={loading || !title.trim()}
              className="w-full py-5 rounded-2xl font-display text-xl tracking-[0.2em] text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed transition-all hover:scale-[1.01] active:scale-[0.99]"
            >
              {loading ? <><Loader2 className="w-5 h-5 animate-spin" />GERANDO...</> : <><Wand2 className="w-5 h-5" />GERAR THUMBNAIL</>}
            </button>

            {error && <div className="bg-destructive/10 border border-destructive/30 rounded-2xl px-4 py-3 text-sm text-destructive">{error}</div>}
          </div>

          <div className="lg:col-span-5 animate-fade-in-up" style={{ animationDelay: "200ms" }}>
            <label className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase">Resultado Final</label>
            <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl aspect-video flex items-center justify-center overflow-hidden relative shadow-2xl">
              {loading && (
                <div className="absolute inset-0 z-10 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                  <div className="w-12 h-12 rounded-full border-2 border-orange/30 border-t-orange animate-spin" />
                  <p className="text-[10px] font-bold tracking-[0.2em] text-orange uppercase">Renderizando...</p>
                </div>
              )}
              {result && !loading && <img src={result} alt="Thumbnail" className="w-full h-full object-contain rounded-xl" />}
              {!result && !loading && (
                <div className="flex flex-col items-center gap-4 text-[hsl(var(--text-dim))]">
                  <div className="w-16 h-16 rounded-full border border-white/5 flex items-center justify-center mb-2">
                    <Paintbrush className="w-8 h-8 opacity-20" />
                  </div>
                  <p className="text-[10px] font-bold tracking-[0.3em] uppercase">Layout Vazio</p>
                </div>
              )}

              {result && !loading && (
                <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/90 to-transparent">
                  <button onClick={() => downloadOriginalMedia(result, "unicfilm-thumbnail.png")} className="w-full py-3.5 rounded-xl bg-orange text-white text-xs font-bold tracking-widest flex items-center justify-center gap-2 shadow-xl shadow-orange/30 transition-transform hover:scale-105">
                    <Download className="w-4 h-4" /> BAIXAR
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <section>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[hsl(var(--text-secondary))]">Suas thumbnails</h2>
          <HistoryList types={["thumbnail"]} />
        </section>
      </div>
    </ToolPageLayout>
  );
}
