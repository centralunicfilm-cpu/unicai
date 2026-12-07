import { useState } from "react";
import { Armchair, ArrowRight, Download, ImageIcon, Loader2, Plus, Wand2 } from "lucide-react";
import { toast } from "sonner";
import ToolPageLayout from "@/components/ToolPageLayout";
import ImageDropZone from "@/components/ImageDropZone";
import UnicCodeGate from "@/components/UnicCodeGate";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import GptEffort from "@/components/GptEffort";
import GenerationProgress from "@/components/GenerationProgress";
import { useToolGenerations } from "@/hooks/useToolGenerations";
import { startGeneration } from "@/lib/generations";
import { architectureRequest, type GptEffortLevel } from "@/lib/unicAI";
import { useAuth } from "@/contexts/AuthContext";
import HistoryList from "@/components/HistoryList";
import room from "@/assets/arquitetura/room.jpg";
import sofa from "@/assets/arquitetura/sofa.jpg";
import house from "@/assets/arquitetura/house.jpg";
import plan from "@/assets/arquitetura/plan.jpg";
import sketch from "@/assets/arquitetura/sketch.jpg";
import interiorAfter from "@/assets/arquitetura/interior.webp";
import mixerAfter from "@/assets/arquitetura/mixer.webp";
import scenarioAfter from "@/assets/arquitetura/scenario.webp";
import floorAfter from "@/assets/arquitetura/floor.webp";
import sketchAfter from "@/assets/arquitetura/sketchr.webp";

interface Tool {
  /** Modelo do plano da ModelsLab. Sem ele, a ferramenta usa só o GPT Image 2.6. */
  model?: string;
  name: string;
  description: string;
  photo: string;
  placeholder: string;
  action: string;
  needsObject?: boolean;
  needsPrompt?: boolean;
  scenario?: boolean;
  /** Modelo cobrado por imagem (GPT Image 2.6). O resultado sai na proporção do esboço. */
  gptModel?: string;
  example?: { before: string; object?: string; after: string; prompt: string };
}

const tools: Tool[] = [
  {
    model: "sketch-renderer",
    gptModel: "gpt-sketch-render",
    name: "Esboço para foto",
    description: "Envie o esboço da fachada ou do interior e receba uma foto realista.",
    photo: "Esboço",
    placeholder: "Ex.: casa moderna, paredes brancas, madeira e vidro",
    action: "Transformar em foto",
    example: { before: sketch, after: sketchAfter, prompt: "Modern house, white walls, large windows, wood accents" },
  },
  {
    gptModel: "gpt-sketch-show",
    name: "Sketch para Show",
    description: "Envie o esboço do palco e receba uma foto realista do show montado, com LED, estrutura e luz.",
    photo: "Esboço do palco",
    placeholder: "Ex.: show sertanejo à noite, painéis de LED com fogo, luz âmbar, fumaça baixa, público na frente",
    action: "Transformar em show",
  },
  {
    model: "interior",
    name: "Redecorar",
    description: "Envie a foto do ambiente e diga o estilo: a IA redecora mantendo paredes, janelas e ângulo.",
    photo: "Foto do ambiente",
    placeholder: "Ex.: sala moderna escandinava, sofá cinza, tapete claro, luz quente",
    action: "Redecorar",
    example: { before: room, after: interiorAfter, prompt: "Living room, modern Scandinavian style, sofa, tall lamp, rug" },
  },
  {
    model: "Interior-Mixer",
    name: "Colocar objeto",
    description: "Envie a foto do ambiente e a do móvel ou objeto: a IA coloca o objeto na cena, com luz e sombra.",
    photo: "Foto do ambiente",
    placeholder: "Ex.: sofá encostado na parede da janela",
    action: "Colocar objeto",
    needsObject: true,
    example: { before: room, object: sofa, after: mixerAfter, prompt: "Green velvet sofa in the middle of the room" },
  },
  {
    model: "interior_object_removal",
    name: "Remover objeto",
    description: "Envie a foto e escreva o que deve sair: a IA tira o objeto e preenche o lugar.",
    photo: "Foto do ambiente",
    placeholder: "Ex.: o sofá, o carro vermelho, a pessoa ao fundo",
    action: "Remover objeto",
    needsPrompt: true,
  },
  {
    model: "scenario-changer",
    name: "Trocar cenário",
    description: "Envie a foto da fachada e escolha o cenário: veja a casa na praia, no deserto, no campo ou na floresta.",
    photo: "Foto da fachada",
    placeholder: "Ex.: fim de tarde, gramado verde, luzes do jardim acesas",
    action: "Trocar cenário",
    scenario: true,
    example: { before: house, after: scenarioAfter, prompt: "" },
  },
  {
    model: "floor-planning",
    name: "Planta",
    description: "Envie a planta baixa e receba a planta renderizada, mobiliada, vista de cima.",
    photo: "Planta baixa",
    placeholder: "Ex.: piso de madeira, cozinha americana, quarto de casal",
    action: "Renderizar planta",
    example: { before: plan, after: floorAfter, prompt: "Living room with sofa and coffee table instead of the second bedroom" },
  },
];

const scenarios = [
  { id: "beach", name: "Praia" },
  { id: "plain", name: "Campo" },
  { id: "desert", name: "Deserto" },
  { id: "taiga", name: "Floresta fria" },
];

const labelClass = "block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase";

async function assetToDataUrl(src: string): Promise<string> {
  const blob = await (await fetch(src)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Não foi possível abrir o exemplo."));
    reader.readAsDataURL(blob);
  });
}

function imageAspect(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / img.naturalHeight);
    img.onerror = () => reject(new Error("Não foi possível abrir o esboço."));
    img.src = src;
  });
}

function Example({ src, label }: { src: string; label: string }) {
  return (
    <figure className="min-w-0 flex-1">
      <img src={src} alt={`Exemplo: ${label}`} className="w-full aspect-[4/3] object-cover rounded-xl" />
      <figcaption className="mt-2 text-xs text-[hsl(var(--text-dim))]">{label}</figcaption>
    </figure>
  );
}

export default function Architecture() {
  const { user } = useAuth();
  const [tool, setTool] = useState(tools[0]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [object, setObject] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [scenario, setScenario] = useState("beach");
  const [useGpt, setUseGpt] = useState(true);
  const [effort, setEffort] = useState<GptEffortLevel>("medio");
  const [result, setResult] = useState<string | null>(null);
  const { active, sending: loading } = useToolGenerations("render", (item) => item.url && setResult(item.url));

  const ready = !!photo && (!tool.needsObject || !!object) && (!tool.needsPrompt || !!prompt.trim());

  const selectTool = (next: Tool) => {
    setTool(next);
    setPrompt("");
    setResult(null);
  };

  const loadExample = async () => {
    if (!tool.example) return;
    try {
      const { before, object: item, prompt: text } = tool.example;
      setPhoto(await assetToDataUrl(before));
      if (item) setObject(await assetToDataUrl(item));
      setPrompt(text);
      setScenario("beach");
      setResult(null);
    } catch {
      toast.error("Não foi possível abrir o exemplo.");
    }
  };

  const handleGenerate = async () => {
    if (!ready || loading || !photo || !user) return;
    setResult(null);
    const gpt = tool.gptModel && (useGpt || !tool.model);
    try {
      const aspect = gpt ? await imageAspect(photo) : undefined;
      startGeneration({
        userId: user.id,
        type: "render",
        prompt: prompt.trim(),
        engine: gpt ? `${tool.name} · GPT Image 2.6` : tool.name,
        request: architectureRequest({
          model: (gpt ? tool.gptModel : tool.model)!,
          images: tool.needsObject && object ? [photo, object] : [photo],
          prompt: prompt.trim(),
          scenario: tool.scenario ? scenario : undefined,
          aspect,
          effort: gpt ? effort : undefined,
        }),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar.");
    }
  };

  return (
    <ToolPageLayout icon={Armchair} title="SKETCH PARA RENDER" subtitle="Transforme esboços, palcos e plantas em render, redecore ambientes e troque cenários" badge="IA">
      <div className="max-w-6xl mx-auto space-y-8">
        <div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
            {tools.map((t) => (
              <button
                key={t.name}
                onClick={() => selectTool(t)}
                disabled={loading}
                aria-pressed={tool === t}
                className={`min-h-14 px-3 py-2.5 rounded-xl text-xs font-bold transition-all disabled:cursor-not-allowed ${tool === t ? "bg-orange text-white shadow-lg shadow-orange/20" : "bg-[hsl(var(--surface))] text-[hsl(var(--text-secondary))] border border-white/5 hover:border-orange/30"}`}
              >
                {t.name}
              </button>
            ))}
          </div>
          <p className="mt-4 text-sm text-[hsl(var(--text-secondary))]">{tool.description}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-6 min-w-0">
            <div className={tool.needsObject ? "grid grid-cols-2 gap-4" : ""}>
              <ImageDropZone label={tool.photo} optional={false} value={photo} onChange={(url) => setPhoto(url)} accept="image/png,image/jpeg,image/webp" />
              {tool.needsObject && (
                <ImageDropZone label="Foto do objeto" optional={false} value={object} onChange={(url) => setObject(url)} accept="image/png,image/jpeg,image/webp" />
              )}
            </div>

            {tool.gptModel && (
              <div>
                <span className={labelClass}>Modelo</span>
                {tool.model && (
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    {[true, false].map((gpt) => (
                      <button
                        key={String(gpt)}
                        onClick={() => setUseGpt(gpt)}
                        disabled={loading}
                        aria-pressed={useGpt === gpt}
                        className={`py-2.5 rounded-xl text-xs font-bold transition-all disabled:cursor-not-allowed ${useGpt === gpt ? "bg-white text-black" : "bg-white/5 text-white/50 hover:text-white"}`}
                      >
                        {gpt ? "GPT Image 2.6" : "ModelsLab"}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-xs text-[hsl(var(--text-dim))]">
                  {useGpt || !tool.model ? "GPT Image 2.6, na proporção do esboço." : "Incluso no plano da ModelsLab."}
                </p>
              </div>
            )}

            {tool.gptModel && (useGpt || !tool.model) && (
              <GptEffort value={effort} onChange={setEffort} disabled={loading} />
            )}

            {tool.scenario && (
              <div>
                <span className={labelClass}>Cenário</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {scenarios.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setScenario(s.id)}
                      aria-pressed={scenario === s.id}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-all ${scenario === s.id ? "bg-white text-black" : "bg-white/5 text-white/50 hover:text-white"}`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="arch-prompt" className={labelClass}>
                {tool.needsPrompt ? "O que deve sair da foto" : "O que você quer (opcional)"}
              </label>
              <textarea
                id="arch-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={tool.placeholder}
                maxLength={tool.needsPrompt ? 300 : 1500}
                rows={3}
                className="w-full bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl px-5 py-4 text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-dim))] resize-none input-glow focus:outline-none transition-all"
              />
            </div>

            <UnicCodeGate />

            <button
              onClick={handleGenerate}
              disabled={!ready || loading}
              className="w-full py-5 rounded-2xl font-display text-xl tracking-[0.15em] uppercase text-[hsl(var(--primary-foreground))] bg-orange btn-glow flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
              {loading ? "Enviando..." : tool.action}
            </button>
          </div>

          <div className="space-y-4 min-w-0">
            <span className={labelClass}>Resultado</span>
            <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl aspect-[4/3] flex items-center justify-center overflow-hidden relative">
              {result ? (
                <img src={result} alt="Resultado" className="w-full h-full object-contain" />
              ) : active[0] ? (
                <GenerationProgress item={active[0]} others={active.length - 1} />
              ) : (
                <div className="flex flex-col items-center gap-3 text-[hsl(var(--text-dim))]">
                  <ImageIcon className="w-12 h-12 opacity-20" />
                  <p className="text-sm">O resultado aparecerá aqui</p>
                </div>
              )}
            </div>
            <button
              onClick={() => result && downloadOriginalMedia(result, "unicfilm-arquitetura.png")}
              disabled={!result}
              className="w-full py-3 rounded-xl border border-orange/30 text-orange text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" /> Baixar
            </button>
          </div>
        </div>

        {tool.example && (
          <section className="rounded-2xl border border-white/5 bg-[hsl(var(--surface))] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[hsl(var(--text-primary))]">Exemplo</h2>
              <button onClick={loadExample} disabled={loading} className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-40">
                Testar com este exemplo
              </button>
            </div>
            <div className="flex items-center gap-3">
              <Example src={tool.example.before} label="Antes" />
              {tool.example.object && (
                <>
                  <Plus className="w-4 h-4 shrink-0 text-orange" />
                  <Example src={tool.example.object} label="Objeto" />
                </>
              )}
              <ArrowRight className="w-4 h-4 shrink-0 text-orange" />
              <Example src={tool.example.after} label="Depois" />
            </div>
          </section>
        )}

        <section>
          <h2 className={labelClass}>Seus renders</h2>
          <HistoryList types={["render"]} />
        </section>
      </div>
    </ToolPageLayout>
  );
}
