// UNIC AI: modelos da ModelsLab, e o GPT Image 2.6 da Runware, pelo Worker "unic-ai". As chaves ficam no Worker;
// aqui só existe a senha da equipe, guardada neste navegador.

// Endereço público (não é segredo): quem protege é a senha.
const BASE = ((import.meta.env.VITE_UNIC_AI_URL as string | undefined) || "https://unic-ai.canalderespeito.workers.dev").replace(/\/+$/, "");
const CODE_KEY = "unicfilm.unicai.code";
const CHANGED = "unicfilm:unicai";

// As engines antigas (Runware etc.) continuam no código e no relay, só não aparecem.
// Mude para true para mostrar de novo em Gerar Imagem e Gerar Vídeo.
export const SHOW_OTHER_ENGINES: boolean = false;

export const UNIC_IMAGE_MODELS: Record<string, string> = {
  "GPT Image 2.6": "gpt-image-2.6",
  "FLUX 3 Klein": "flux-3-klein",
  "FLUX 2 Dev": "flux-2-dev",
  "Z-Image Turbo": "z-image-turbo",
};

export const GPT_ENGINE = "GPT Image 2.6";
export type GptEffortLevel = "medio" | "alto";

export const UNIC_IMAGE_HINT = "GPT Image 2.6 vai até 1500 px, com ou sem referência, e é cobrado por imagem. FLUX 3 Klein vai até 2048 px. Os outros, e as edições com referência no FLUX, vão até 1024 px.";

export type VideoImage = "reference" | "start" | "end";
export const H3_REFERENCES = "H3 Fast Referências";
export const H3_START_END = "H3 Início e Fim";

/** images: os campos de imagem que o modelo usa, na ordem em que são enviados. */
export const UNIC_VIDEO_MODELS: Record<string, { id: string; min: number; max: number; images: VideoImage[]; hint: string }> = {
  "H3 Fast Texto": { id: "h3-minimax-t2v-fast", min: 5, max: 15, images: [], hint: "MiniMax H3 Fast: texto para vídeo em 768p, com som. Sempre em 16:9." },
  [H3_REFERENCES]: { id: "h3-minimax-ref-to-video-fast", min: 5, max: 15, images: ["start", "reference"], hint: "MiniMax H3 Fast: use Referência, Frame Inicial ou os dois. A proporção segue a primeira imagem." },
  [H3_START_END]: { id: "h3-minimax-start-end-frame", min: 5, max: 15, images: ["start", "end"], hint: "MiniMax H3: o vídeo começa no Frame Inicial e termina no Frame Final. Use duas imagens na mesma proporção. É mais lento que os modelos Fast." },
  "LTX 2.3": { id: "ltx-2.3", min: 5, max: 12, images: [], hint: "Texto para vídeo, com som, em 16:9, 9:16 ou 1:1." },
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

async function call(path: string, code: string, body?: unknown, contentType = "application/json") {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${encodeURIComponent(code)}`, "Content-Type": contentType },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch {
    throw new UnicError("Sem conexão com a UNIC AI. Confira a internet.", 0);
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new UnicError(data.error || "Falha na UNIC AI. Tente de novo.", resp.status);
  return data;
}

const MAX_FILE = 95 * 1024 * 1024;

async function upload(file: Blob, code: string): Promise<string> {
  if (file.size > MAX_FILE) throw new Error("O arquivo pode ter até 95 MB.");
  const { arquivo } = await call("/enviar", code, file, file.type || "application/octet-stream");
  return arquivo;
}

export async function unicLogin(code: string): Promise<void> {
  await call("/entrar", code, {});
  setUnicCode(code);
}

export interface UnicFile {
  url: string;
  nome: string | null;
}

async function run(body: Record<string, unknown>, file?: Blob): Promise<UnicFile[]> {
  const code = unicCode();
  if (!code) throw new Error("Digite a senha da equipe da UNIC AI para gerar.");
  try {
    const arquivo = file ? await upload(file, code) : undefined;
    let job = await call("/gerar", code, { ...body, arquivo });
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
    return job.arquivos?.length ? job.arquivos : [{ url: job.url, nome: null }];
  } catch (e) {
    if (e instanceof UnicError && e.status === 401) {
      setUnicCode("");
      throw new Error("Senha da UNIC AI incorreta ou trocada. Digite de novo.");
    }
    throw e;
  }
}

// ---------- Pedidos que passam pela fila (src/lib/generations.ts) ----------
export type UnicRequest = { modelo: string; [field: string]: unknown };

export interface UnicJob {
  id: string;
  estado: "gerando" | "pronto" | "falhou";
  /** Posição na fila; sem ela, já está gerando. */
  fila?: number;
  url?: string;
  error?: string;
}

export function imageRequest(args: {
  prompt: string;
  style: string;
  ratio: string;
  engine: string;
  effort?: GptEffortLevel;
  referenceImages: string[];
}): UnicRequest {
  return {
    modelo: UNIC_IMAGE_MODELS[args.engine],
    // Com referência o texto é uma instrução de edição: o estilo atrapalharia.
    prompt: args.referenceImages.length ? args.prompt : `${args.prompt}. Estilo visual: ${args.style}.`,
    proporcao: args.ratio,
    referencias: args.referenceImages,
    esforco: args.effort,
  };
}

export function videoRequest(args: {
  prompt: string;
  style: string;
  ratio: string;
  engine: string;
  duration: number;
  referenceImage: string | null;
  startFrame: string | null;
  endFrame: string | null;
}): UnicRequest {
  const model = UNIC_VIDEO_MODELS[args.engine];
  const images = { reference: args.referenceImage, start: args.startFrame, end: args.endFrame };
  return {
    modelo: model.id,
    prompt: `${args.prompt}. Estilo visual: ${args.style}.`,
    proporcao: args.ratio,
    duracao: args.duration,
    referencias: model.images.map((kind) => images[kind]).filter(Boolean),
    primeiroQuadro: !!args.startFrame,
  };
}

export function architectureRequest(args: { model: string; images: string[]; prompt: string; scenario?: string; aspect?: number; effort?: GptEffortLevel }): UnicRequest {
  return { modelo: args.model, referencias: args.images, prompt: args.prompt, cenario: args.scenario, aspecto: args.aspect, esforco: args.effort };
}

export function soundRequest(prompt: string, duration: number): UnicRequest {
  return { modelo: "sfx", prompt, duracao: duration };
}

/** Senha trocada: esquece a antiga, para a tela pedir a nova. */
function forgetCode(e: unknown, code: string) {
  if (e instanceof UnicError && e.status === 401 && unicCode() === code) setUnicCode("");
}

export async function sendJob(id: string, request: UnicRequest): Promise<UnicJob> {
  const code = unicCode();
  try {
    return await call("/gerar", code, { ...request, id });
  } catch (e) {
    forgetCode(e, code);
    throw e;
  }
}

/** null = o servidor não conhece esta geração. */
export async function checkJob(id: string): Promise<UnicJob | null> {
  const code = unicCode();
  try {
    return await call(`/tarefa/${id}`, code);
  } catch (e) {
    if (e instanceof UnicError && e.status === 404) return null;
    forgetCode(e, code);
    throw e;
  }
}

/** O pedido pode ter chegado mesmo sem resposta (queda de rede) ou já estar lá (409). */
export const maybeSent = (e: unknown) => e instanceof UnicError && (e.status === 0 || e.status === 409 || e.status >= 520);

export async function removeBackground(image: string): Promise<string> {
  const [{ url }] = await run({ modelo: "background-remover-1", referencias: [image] });
  return url;
}

export function isolateVocals(file: File): Promise<UnicFile[]> {
  return run({ modelo: "vocal_isolator" }, file);
}

export async function narrateWithVoice(text: string, voice: File): Promise<string> {
  const [{ url }] = await run({ modelo: "drama-3", prompt: text }, voice);
  return url;
}

// A transcrição aceita WAV, MP3, FLAC e OPUS. O resto (vídeo, M4A) vira WAV mono 16 kHz aqui mesmo.
async function toSpeechAudio(file: File): Promise<Blob> {
  if (/\.(mp3|wav|flac|opus)$/i.test(file.name) && file.type.startsWith("audio/")) return file;
  let decoded: AudioBuffer;
  try {
    decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("Não consegui ler o áudio deste arquivo. Converta para MP3 ou WAV.");
  }
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([view], { type: "audio/wav" });
}

// O resultado pode vir como texto puro ou JSON com trechos { text }.
export function transcriptText(raw: string): string {
  const collect = (value: unknown): string => {
    if (typeof value === "string") return value.trim();
    if (Array.isArray(value)) return value.map(collect).filter(Boolean).join("\n");
    if (value && typeof value === "object") {
      const o = value as Record<string, unknown>;
      return collect(o.text ?? o.transcription ?? o.output ?? o.chunks ?? o.segments ?? "");
    }
    return "";
  };
  try {
    return collect(JSON.parse(raw)) || raw.trim();
  } catch {
    return raw.trim();
  }
}

export async function fetchTranscript(url: string): Promise<string> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error("A transcrição não abriu. Tente de novo.");
  return transcriptText(await resp.text());
}

export async function transcribe(file: File, language: string): Promise<{ text: string; url: string }> {
  const [{ url }] = await run({ modelo: "speech-to-text", idioma: language }, await toSpeechAudio(file));
  return { text: await fetchTranscript(url), url };
}

export const isStoredInUnic = (url: string) => url.startsWith(`${BASE}/media/`);

/** Envia o que mudou neste navegador e recebe o histórico completo da pessoa. */
export async function exchangeHistory<T>(email: string, itens: T[], apagados: string[]): Promise<T[]> {
  const code = unicCode();
  try {
    return (await call("/historico", code, { email, itens, apagados })).itens;
  } catch (e) {
    forgetCode(e, code);
    throw e;
  }
}

/** Envia o que foi publicado ou apagado aqui e recebe a galeria da equipe. */
export async function exchangeGallery<T>(itens: T[], apagados: string[]): Promise<T[]> {
  const code = unicCode();
  try {
    return (await call("/galeria", code, { itens, apagados })).itens;
  } catch (e) {
    forgetCode(e, code);
    throw e;
  }
}

export interface UnicUsage {
  tipo: "imagem" | "gpt" | "video" | "audio" | "texto";
  usados: number;
  limite: number;
}

export async function getUnicUsage(): Promise<UnicUsage[]> {
  return (await call("/uso", unicCode())).uso;
}

export interface UnicFailure {
  codigo: string;
  etapa: string;
  quando: number;
  modelo: string | null;
  motivo: string;
  segundos: number;
}

export async function listUnicFailures(): Promise<UnicFailure[]> {
  return (await call("/falhas", unicCode())).falhas;
}
