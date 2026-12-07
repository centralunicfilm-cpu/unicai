// Histórico de tudo que a pessoa gerou, guardado neste navegador. Os arquivos ficam no R2 da UNIC AI.
import { deleteBlob } from "./mediaCache";

export const HISTORY_TYPES = {
  image: "Imagem",
  video: "Vídeo",
  thumbnail: "Thumbnail",
  render: "Sketch e ambientes",
  background: "Sem fundo",
  narration: "Narração",
  audio: "Áudio separado",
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
const MAX_ITEMS = 200;
const keyOf = (userId: string, type: HistoryType) => `unicfilm.local.history.${userId}.${type}`;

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
}

export function recordHistory(userId: string | undefined, item: Pick<LocalHistoryItem, "type" | "url" | "prompt" | "engine">) {
  if (!userId) return;
  saveLocalHistoryItem(userId, { ...item, prompt: item.prompt.slice(0, 500), id: crypto.randomUUID(), createdAt: new Date().toISOString() });
}

export function removeLocalHistoryItem(userId: string, type: HistoryType, id: string) {
  write(userId, type, loadLocalHistory(userId, type).filter((item) => item.id !== id));
  if (type === "image") void deleteBlob(`img-${id}`);
}

export function subscribeHistory(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}
