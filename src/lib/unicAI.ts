// UNIC AI: modelos da ModelsLab pelo Worker "unic-ai". A chave fica no Worker;
// aqui só existe a senha da equipe, guardada neste navegador.

// Endereço público (não é segredo): quem protege é a senha.
const BASE = ((import.meta.env.VITE_UNIC_AI_URL as string | undefined) || "https://unic-ai.canalderespeito.workers.dev").replace(/\/+$/, "");
const CODE_KEY = "unicfilm.unicai.code";
const CHANGED = "unicfilm:unicai";

export const UNIC_IMAGE_MODELS: Record<string, string> = {
  "FLUX 3 Klein": "flux-3-klein",
  "FLUX 2 Dev": "flux-2-dev",
  "FLUX Klein 9B": "flux-klein",
  "Z-Image Turbo": "z-image-turbo",
  "Qwen Edit 2.1": "qwen-edit-2.1",
};

export const UNIC_VIDEO_MODELS: Record<string, { id: string; min: number; max: number; hint: string }> = {
  "LTX 2.3": { id: "ltx-2.3", min: 5, max: 12, hint: "Texto para vídeo, com som. Proporções 16:9, 9:16 e 1:1." },
  "Wan 2.2": { id: "wan2.2", min: 5, max: 7, hint: "Anima a imagem de Referência, sem som. A proporção segue a foto." },
};

export function unicCode(): string {
  try {
    return localStorage.getItem(CODE_KEY) || "";
  } catch {
    return "";
  }
}

function setUnicCode(code: string) {
  try {
    if (code) localStorage.setItem(CODE_KEY, code);
    else localStorage.removeItem(CODE_KEY);
  } catch {
    /* ignora */
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function subscribeUnicCode(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

class UnicError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call(path: string, code: string, body?: unknown) {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${encodeURIComponent(code)}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new UnicError("Sem conexão com a UNIC AI. Confira a internet.", 0);
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new UnicError(data.error || "Falha na UNIC AI. Tente de novo.", resp.status);
  return data;
}

export async function unicLogin(code: string): Promise<void> {
  await call("/entrar", code, {});
  setUnicCode(code);
}

async function generate(body: Record<string, unknown>): Promise<string> {
  const code = unicCode();
  if (!code) throw new Error("Digite a senha da equipe da UNIC AI para gerar.");
  try {
    let job = await call("/gerar", code, body);
    const deadline = Date.now() + 30 * 60 * 1000;
    while (job.estado === "gerando") {
      if (Date.now() > deadline) throw new Error("A geração demorou demais. Tente de novo.");
      await new Promise((resolve) => setTimeout(resolve, 4000));
      try {
        job = await call(`/tarefa/${job.id}`, code);
      } catch (e) {
        // Queda rápida de rede não perde a geração em andamento.
        if (!(e instanceof UnicError) || (e.status !== 0 && e.status < 500)) throw e;
      }
    }
    if (job.estado !== "pronto" || !job.url) throw new Error(job.error || "A IA não conseguiu gerar.");
    return job.url;
  } catch (e) {
    if (e instanceof UnicError && e.status === 401) {
      setUnicCode("");
      throw new Error("Senha da UNIC AI incorreta ou trocada. Digite de novo.");
    }
    throw e;
  }
}

export async function generateUnicImage(args: {
  prompt: string;
  style: string;
  ratio: string;
  engine: string;
  referenceImages: string[];
}): Promise<{ imageUrl: string }> {
  // Com referência o texto é uma instrução de edição: o estilo atrapalharia.
  const prompt = args.referenceImages.length ? args.prompt : `${args.prompt}. Estilo visual: ${args.style}.`;
  const imageUrl = await generate({
    modelo: UNIC_IMAGE_MODELS[args.engine],
    prompt,
    proporcao: args.ratio,
    referencias: args.referenceImages,
  });
  return { imageUrl };
}

export async function generateUnicVideo(args: {
  prompt: string;
  style: string;
  ratio: string;
  engine: string;
  duration: number;
  referenceImage: string | null;
}): Promise<{ videoUrl: string }> {
  const videoUrl = await generate({
    modelo: UNIC_VIDEO_MODELS[args.engine].id,
    prompt: `${args.prompt}. Estilo visual: ${args.style}.`,
    proporcao: args.ratio,
    duracao: args.duration,
    referencias: args.referenceImage ? [args.referenceImage] : [],
  });
  return { videoUrl };
}
