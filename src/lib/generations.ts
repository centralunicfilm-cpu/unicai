// Gerações em andamento. Ficam fora das páginas: sair da tela, recarregar ou fechar o site não
// interrompe, porque quem gera é o servidor. Aqui só acompanhamos e avisamos quando fica pronto.
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { loadLocalHistory, saveLocalHistoryItem, type HistoryType } from "./history";
import { checkJob, maybeSent, sendJob, unicCode, type UnicJob, type UnicRequest } from "./unicAI";

export interface Generation {
  id: string;
  userId: string;
  type: HistoryType;
  prompt: string;
  engine: string;
  createdAt: string;
  state: "sending" | "queued" | "running" | "done" | "failed";
  position?: number;
  startedAt?: number;
  /** Quanto costuma levar, em segundos. A porcentagem é uma estimativa feita com isto. */
  expected: number;
  timeKey: string;
  url?: string;
  error?: string;
}

export const GENERATION_ROUTES: Partial<Record<HistoryType, { path: string; ready: string }>> = {
  image: { path: "/image-gen", ready: "Imagem pronta!" },
  video: { path: "/video-gen", ready: "Vídeo pronto!" },
  thumbnail: { path: "/thumbnail-gen", ready: "Thumbnail pronta!" },
  render: { path: "/arquitetura", ready: "Render pronto!" },
  sfx: { path: "/efeitos-sonoros", ready: "Efeito sonoro pronto!" },
};

const PREFIX = "unicfilm.local.generation.";
const TIMES_KEY = "unicfilm.local.generation-times";
const FINISHED = "unicfilm:generation";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let items: Generation[] = [];
const listeners = new Set<() => void>();

function publish(next: Generation[]) {
  items = next;
  listeners.forEach((listener) => listener());
}

// Uma chave por geração: duas abas abertas não apagam o trabalho uma da outra.
function store(item: Generation) {
  try {
    localStorage.setItem(PREFIX + item.id, JSON.stringify(item));
  } catch {
    /* sem espaço: continua valendo nesta aba */
  }
}

function update(id: string, change: Partial<Generation>) {
  const current = items.find((item) => item.id === id);
  if (!current) return;
  if (Object.entries(change).every(([key, value]) => current[key as keyof Generation] === value)) return;
  const next = { ...current, ...change };
  if (next.state !== "done" && next.state !== "failed") store(next);
  publish(items.map((item) => (item.id === id ? next : item)));
}

function times(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(TIMES_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function expectedSeconds(type: HistoryType, model: string, key: string): number {
  const known = times()[key];
  if (known) return known;
  if (type === "video") return 120;
  if (type === "sfx") return 12;
  return model.startsWith("gpt") ? 35 : 20;
}

function learn(item: Generation) {
  if (!item.startedAt) return;
  const seconds = (Date.now() - item.startedAt) / 1000;
  const all = times();
  const before = all[item.timeKey];
  try {
    localStorage.setItem(TIMES_KEY, JSON.stringify({ ...all, [item.timeKey]: Math.max(3, Math.round(before ? before * 0.6 + seconds * 0.4 : seconds)) }));
  } catch {
    /* ignora */
  }
}

/** Estimativa pelo tempo que costuma levar: desacelera no fim e só o resultado fecha os 100%. */
export function estimatePercent(item: Generation, now = Date.now()): number {
  if (item.state === "done") return 100;
  if (!item.startedAt) return 0;
  const x = Math.max(0, now - item.startedAt) / 1000 / item.expected;
  return Math.floor(x < 1 ? 90 * (1 - (1 - x) ** 1.6) : 90 + 9 * (1 - Math.exp(1 - x)));
}

function finish(id: string, result: Pick<Generation, "url" | "error">, live: boolean) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  // Com duas abas abertas, só a primeira a saber avisa e grava.
  const first = !!localStorage.getItem(PREFIX + id);
  localStorage.removeItem(PREFIX + id);
  if (result.url) {
    if (live) learn(item);
    if (!loadLocalHistory(item.userId, item.type).some((entry) => entry.id === id)) {
      saveLocalHistoryItem(item.userId, { id, url: result.url, prompt: item.prompt.slice(0, 500), engine: item.engine, type: item.type, createdAt: new Date().toISOString() });
    }
  }
  const finished: Generation = { ...item, ...result, position: undefined, state: result.url ? "done" : "failed" };
  // O que ficou pronto vai para o histórico; a falha fica na lista até a pessoa fechar.
  publish(result.url ? items.filter((entry) => entry.id !== id) : items.map((entry) => (entry.id === id ? finished : entry)));
  if (first) {
    const route = GENERATION_ROUTES[item.type];
    if (!result.url) toast.error(result.error);
    else if (route && window.location.hash === `#${route.path}`) toast.success(route.ready);
    else toast.success(route?.ready ?? "Pronto!", { duration: 10000, action: { label: "Ver", onClick: () => (window.location.hash = route?.path ?? "/history") } });
  }
  window.dispatchEvent(new CustomEvent<Generation>(FINISHED, { detail: finished }));
}

function apply(id: string, job: UnicJob, live: boolean): boolean {
  if (job.estado === "gerando") {
    const startedAt = items.find((item) => item.id === id)?.startedAt;
    update(id, job.fila ? { state: "queued", position: job.fila, startedAt: undefined } : { state: "running", position: undefined, startedAt: startedAt ?? Date.now() });
    return false;
  }
  finish(id, job.estado === "pronto" && job.url ? { url: job.url } : { error: job.error || "A IA não conseguiu gerar." }, live);
  return true;
}

async function follow(id: string, live: boolean) {
  let missing = 0;
  while (items.some((item) => item.id === id && item.state !== "failed")) {
    const type = items.find((item) => item.id === id)?.type;
    if (unicCode()) {
      try {
        const job = await checkJob(id);
        if (job) {
          missing = 0;
          if (apply(id, job, live)) return;
        } else if (++missing >= 5) {
          return finish(id, { error: "O envio foi interrompido antes de chegar ao servidor. Gere de novo." }, live);
        }
      } catch {
        /* rede ou senha: tenta de novo, a geração continua no servidor */
      }
    }
    await wait(type === "video" ? 4000 : 2500);
  }
}

export function startGeneration(args: { userId: string; type: HistoryType; prompt: string; engine: string; request: UnicRequest }) {
  if (!unicCode()) throw new Error("Digite a senha da equipe da UNIC AI para gerar.");
  const { request, ...rest } = args;
  const timeKey = [request.modelo, request.duracao, request.esforco].filter(Boolean).join(":");
  const item: Generation = {
    ...rest,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    state: "sending",
    timeKey,
    expected: expectedSeconds(args.type, request.modelo, timeKey),
  };
  store(item);
  publish([item, ...items]);
  void (async () => {
    try {
      if (apply(item.id, await sendJob(item.id, request), true)) return;
    } catch (e) {
      if (!maybeSent(e)) return finish(item.id, { error: e instanceof Error ? e.message : "Não foi possível gerar." }, true);
    }
    await follow(item.id, true);
  })();
}

/** Ao abrir o site: volta a acompanhar o que ficou gerando. */
export function resumeGenerations(userId: string) {
  const saved: Generation[] = [];
  for (const key of Object.keys(localStorage).filter((name) => name.startsWith(PREFIX))) {
    try {
      const item = JSON.parse(localStorage.getItem(key) || "") as Generation;
      if (item.userId === userId && !items.some((entry) => entry.id === item.id)) saved.push(item);
    } catch {
      localStorage.removeItem(key);
    }
  }
  if (!saved.length) return;
  publish([...items, ...saved].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  for (const item of saved) void follow(item.id, false);
}

export function dismissGeneration(id: string) {
  publish(items.filter((item) => item.id !== id || item.state !== "failed"));
}

export function onGenerationFinished(callback: (item: Generation) => void): () => void {
  const handler = (event: Event) => callback((event as CustomEvent<Generation>).detail);
  window.addEventListener(FINISHED, handler);
  return () => window.removeEventListener(FINISHED, handler);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useGenerations(): Generation[] {
  return useSyncExternalStore(subscribe, () => items);
}
