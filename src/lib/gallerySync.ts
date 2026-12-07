// Galeria da equipe: o que alguém publica aparece para todos, pelo Worker da UNIC AI.
import { GALLERY_EDITED, listGallery, listRemoved, replaceGallery, type LocalGalleryItem } from "./localGallery";
import { loadLocalHistory } from "./history";
import { exchangeGallery, isStoredInUnic, subscribeUnicCode, unicCode } from "./unicAI";

const SYNCED_KEY = "unicfilm.local.gallery.synced";
const EVERY = 30000;

function readSynced(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(SYNCED_KEY) || "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

// O item pode apontar para a cópia deste navegador; os outros precisam do link guardado no servidor.
function sharedUrl(item: LocalGalleryItem): string | null {
  if (isStoredInUnic(item.mediaUrl)) return item.mediaUrl;
  const original = item.historyId && loadLocalHistory(item.userId, item.mediaType).find((entry) => entry.id === item.historyId)?.url;
  return original && isStoredInUnic(original) ? original : null;
}

async function syncOnce(): Promise<Set<string>> {
  const synced = new Set(readSynced());
  const sent = listGallery().flatMap((item) => {
    const mediaUrl = synced.has(item.id) ? null : sharedUrl(item);
    return mediaUrl ? [{ ...item, mediaUrl, historyId: undefined }] : [];
  });
  const remote = await exchangeGallery<LocalGalleryItem>(sent, listRemoved());

  // Relê tudo: a pessoa pode ter publicado ou apagado algo durante o envio.
  const local = listGallery();
  const removed = new Set(listRemoved());
  const known = new Set([...synced, ...sent.map((item) => item.id)]);
  const online = new Set(remote.map((item) => item.id));
  const next = [
    ...remote.filter((item) => !removed.has(item.id)).map((item) => ({ ...item, historyId: local.find((mine) => mine.id === item.id)?.historyId })),
    ...local.filter((item) => !online.has(item.id) && !known.has(item.id)),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  localStorage.setItem(SYNCED_KEY, JSON.stringify([...online]));
  if (next.map((item) => item.id).join() !== local.map((item) => item.id).join()) replaceGallery(next);
  return online;
}

let queue: Promise<unknown> = Promise.resolve();

/** Devolve os ids que estão na galeria da equipe. */
export function syncGallery(): Promise<Set<string>> {
  const turn = queue.then(syncOnce);
  queue = turn.catch(() => undefined);
  return turn;
}

/** Publicou: só diz que a equipe vê depois que o servidor confirma. */
export async function sharedWithTeam(id: string): Promise<boolean> {
  if (!unicCode()) return false;
  return syncGallery().then((online) => online.has(id), () => false);
}

export function startGallerySync(): () => void {
  const run = () => {
    if (unicCode() && document.visibilityState === "visible") void syncGallery().catch(() => undefined);
  };
  run();
  const timer = window.setInterval(run, EVERY);
  window.addEventListener(GALLERY_EDITED, run);
  window.addEventListener("online", run);
  document.addEventListener("visibilitychange", run);
  const offCode = subscribeUnicCode(run);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener(GALLERY_EDITED, run);
    window.removeEventListener("online", run);
    document.removeEventListener("visibilitychange", run);
    offCode();
  };
}
