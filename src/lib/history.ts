// Histórico de tudo que a pessoa gerou. Este navegador guarda uma cópia e o Worker da
// UNIC AI guarda a lista por e-mail, para valer em qualquer computador.
import { deleteBlob } from "./mediaCache";
import { exchangeHistory, isStoredInUnic, subscribeUnicCode, unicCode } from "./unicAI";

export const HISTORY_TYPES = {
  image: "Imagem",
  video: "Vídeo",
  thumbnail: "Thumbnail",
  render: "Sketch e ambientes",
  background: "Sem fundo",
  narration: "Narração",
  audio: "Áudio separado",
  sfx: "Efeito sonoro",
  transcription: "Transcrição",
} as const;

export type HistoryType = keyof typeof HISTORY_TYPES;

export interface LocalHistoryItem {
  id: string;
  url: string;
  prompt: string;
  engine: string;
  type: HistoryType;
  createdAt: string;
}

const CHANGED = "unicfilm:history";
const EDITED = "unicfilm:history:edited"; // mudança feita aqui, que precisa subir
const MAX_ITEMS = 200;
const keyOf = (userId: string, type: HistoryType) => `unicfilm.local.history.${userId}.${type}`;
const syncedKey = (userId: string) => `unicfilm.local.history.${userId}.synced`;
const removedKey = (userId: string) => `unicfilm.local.history.${userId}.removed`;

function readIds(key: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    /* sem espaço: a próxima sincronização refaz */
  }
}

export function loadLocalHistory(userId: string, type: HistoryType): LocalHistoryItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(keyOf(userId, type)) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(userId: string, type: HistoryType, items: LocalHistoryItem[]) {
  try {
    localStorage.setItem(keyOf(userId, type), JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    /* navegador sem espaço: a geração continua valendo */
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function saveLocalHistoryItem(userId: string, item: LocalHistoryItem) {
  write(userId, item.type, [item, ...loadLocalHistory(userId, item.type)]);
  window.dispatchEvent(new Event(EDITED));
}

export function recordHistory(userId: string | undefined, item: Pick<LocalHistoryItem, "type" | "url" | "prompt" | "engine">) {
  if (!userId) return;
  saveLocalHistoryItem(userId, { ...item, prompt: item.prompt.slice(0, 500), id: crypto.randomUUID(), createdAt: new Date().toISOString() });
}

export function removeLocalHistoryItem(userId: string, type: HistoryType, id: string) {
  write(userId, type, loadLocalHistory(userId, type).filter((item) => item.id !== id));
  if (type === "image") void deleteBlob(`img-${id}`);
  writeIds(removedKey(userId), [id, ...readIds(removedKey(userId))].slice(0, 2000));
  window.dispatchEvent(new Event(EDITED));
}

export function subscribeHistory(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

const BATCH = 200;

async function syncOnce(userId: string, email: string): Promise<void> {
  const types = Object.keys(HISTORY_TYPES) as HistoryType[];
  for (let round = 0; round < 10; round++) {
    const synced = new Set(readIds(syncedKey(userId)));
    const pending = types.flatMap((type) => loadLocalHistory(userId, type)).filter((item) => !synced.has(item.id) && isStoredInUnic(item.url));
    const batch = pending.slice(0, BATCH);
    const removed = readIds(removedKey(userId));
    const remote = await exchangeHistory(email, batch, removed);

    // Relê tudo: a pessoa pode ter gerado ou apagado algo durante o envio.
    const answered = new Set([...synced, ...batch.map((item) => item.id)]);
    const removedNow = readIds(removedKey(userId));
    for (const type of types) {
      const local = loadLocalHistory(userId, type);
      const next = [...local.filter((item) => !answered.has(item.id)), ...remote.filter((item) => item.type === type)]
        .filter((item, i, all) => !removedNow.includes(item.id) && all.findIndex((other) => other.id === item.id) === i)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (next.map((item) => item.id).join() !== local.map((item) => item.id).join()) write(userId, type, next);
    }
    writeIds(syncedKey(userId), [...new Set([...remote.map((item) => item.id), ...batch.map((item) => item.id)])]);
    writeIds(removedKey(userId), removedNow.filter((id) => !removed.includes(id)));
    if (pending.length <= BATCH) return;
  }
}

/** Mantém o histórico desta pessoa igual em todos os computadores enquanto o site está aberto. */
export function startHistorySync(userId: string, email: string): () => void {
  let stopped = false;
  let running = false;
  let again = false;
  const sync = async () => {
    if (stopped || !unicCode()) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        await syncOnce(userId, email);
      } while (again && !stopped);
    } catch {
      /* sem internet ou sem senha: tenta na próxima mudança ou ao voltar para a aba */
    } finally {
      running = false;
    }
  };
  const run = () => void sync();
  const onVisible = () => document.visibilityState === "visible" && run();
  run();
  window.addEventListener(EDITED, run);
  window.addEventListener("online", run);
  document.addEventListener("visibilitychange", onVisible);
  const offCode = subscribeUnicCode(run);
  return () => {
    stopped = true;
    window.removeEventListener(EDITED, run);
    window.removeEventListener("online", run);
    document.removeEventListener("visibilitychange", onVisible);
    offCode();
  };
}
