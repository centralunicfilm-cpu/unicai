// Galeria pública LOCAL (neste Mac).
// Metadados no localStorage + arquivos no IndexedDB (as URLs da Runware expiram).

import { deleteBlob, fetchAndCache, loadBlobUrl } from "./mediaCache";
import { removeLocalHistoryItem } from "./history";

export interface LocalGalleryItem {
  id: string;
  userId: string;
  fullName: string;
  content: string;
  mediaUrl: string; // referência remota (pode expirar; o arquivo real fica no IndexedDB)
  mediaType: "image" | "video";
  createdAt: string;
  historyId?: string; // item correspondente no histórico de quem gerou
}

export interface ResolvedGalleryItem extends LocalGalleryItem {
  displayUrl: string;
}

/** Publicou ou apagou aqui: precisa subir para a equipe. */
export const GALLERY_EDITED = "unicfilm:gallery:edited";
const GALLERY_KEY = "unicfilm.local.gallery";
const MAX_ITEMS = 100;
// Ids apagados aqui: sem isto a sincronização traz o item de volta.
const REMOVED_KEY = "unicfilm.local.gallery.removed";

export function listRemoved(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(REMOVED_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function listGallery(): LocalGalleryItem[] {
  try {
    const raw = localStorage.getItem(GALLERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGallery(items: LocalGalleryItem[]) {
  localStorage.setItem(GALLERY_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
}

export function replaceGallery(items: LocalGalleryItem[]) {
  saveGallery(items);
  window.dispatchEvent(new CustomEvent("unicfilm:gallery"));
}

export async function publishToGallery(args: {
  userId: string;
  fullName: string;
  content: string;
  sourceUrl: string;
  mediaType: "image" | "video";
  historyId?: string;
}): Promise<LocalGalleryItem> {
  const item: LocalGalleryItem = {
    id: crypto.randomUUID(),
    userId: args.userId,
    fullName: args.fullName,
    content: args.content.slice(0, 500),
    mediaUrl: args.sourceUrl,
    mediaType: args.mediaType,
    createdAt: new Date().toISOString(),
    historyId: args.historyId,
  };
  // Guarda o arquivo de verdade neste Mac (não bloqueia em caso de falha — usa a URL remota).
  try {
    await fetchAndCache(args.sourceUrl, `gallery-${item.id}`);
  } catch {
    /* mantém referência remota */
  }
  saveGallery([item, ...listGallery()]);
  return item;
}

export async function resolveGallery(): Promise<ResolvedGalleryItem[]> {
  const items = listGallery();
  return Promise.all(
    items.map(async (item) => ({
      ...item,
      displayUrl: (await loadBlobUrl(`gallery-${item.id}`)) ?? item.mediaUrl,
    }))
  );
}

export function removeFromGallery(id: string) {
  const items = listGallery();
  const removed = items.find((item) => item.id === id);
  localStorage.setItem(REMOVED_KEY, JSON.stringify([id, ...listRemoved()].slice(0, 1000)));
  saveGallery(items.filter((item) => item.id !== id));
  void deleteBlob(`gallery-${id}`);
  window.dispatchEvent(new Event(GALLERY_EDITED));
  if (removed?.historyId) removeLocalHistoryItem(removed.userId, removed.mediaType, removed.historyId);
}

// Mescla item vindo da rede (anfitrião) — sem duplicar. Retorna true se inseriu.
export async function mergeGalleryItem(
  item: LocalGalleryItem,
  dataUrl?: string | null
): Promise<boolean> {
  const skip = () => listRemoved().includes(item.id) || listGallery().some((g) => g.id === item.id);
  if (skip()) return false;
  if (dataUrl) {
    try {
      const { cacheBlob } = await import("./mediaCache");
      const resp = await fetch(dataUrl);
      if (resp.ok) await cacheBlob(`gallery-${item.id}`, await resp.blob());
    } catch {
      /* segue com referência remota */
    }
  }
  if (skip()) return false;
  saveGallery([item, ...listGallery()]);
  return true;
}
