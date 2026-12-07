// Sincronia ONLINE via Worker Cloudflare (entre redes).
// Imagens viajam (R2); VÍDEOS NÃO — só metadados, o arquivo fica local.
// Auth: código da equipe (TEAM_SECRET do Worker).

import { listChat, mergeChatMessage, type ChatMessage } from "./localChat";
import { mergeGalleryItem, type LocalGalleryItem } from "./localGallery";
import { applyRemoteMeta, type MediaMeta } from "./mediaMeta";
import { loadBlobDataUrl } from "./mediaCache";

const CLOUD_HOST_KEY = "unicfilm.local.cloud.host";
const OUTBOX_KEY = "unicfilm.local.chat.outbox";
const CLOUD_SECRET_KEY = "unicfilm.local.cloud.secret";

// URL pública do relay (não é segredo) — o código da equipe é o que protege.
export const DEFAULT_CLOUD_HOST = "unicfilm-relay.central-unicfilm.workers.dev";

type CloudState = "off" | "connecting" | "on";

let ws: WebSocket | null = null;
let connState: CloudState = "off";
let cloudAuthed = false;
let workerHost = "";
let wantConnection = false;
let reconnectTimer: number | null = null;
let cloudClients: Array<{ id: string; name: string }> = [];
let identity: { id: string; name: string } = { id: "", name: "" };

function emitCloud() {
  window.dispatchEvent(new CustomEvent("unicfilm:cloud"));
}

export function subscribeCloud(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener("unicfilm:cloud", handler);
  return () => window.removeEventListener("unicfilm:cloud", handler);
}

export function cloudState(): {
  state: CloudState;
  host: string;
  authed: boolean;
  clients: Array<{ id: string; name: string }>;
} {
  return { state: connState, host: workerHost, authed: cloudAuthed, clients: cloudClients };
}

export function cloudConnected(): boolean {
  return connState === "on" && !!ws && ws.readyState === WebSocket.OPEN;
}

export function savedCloudHost(): string {
  try {
    return localStorage.getItem(CLOUD_HOST_KEY) || "";
  } catch {
    return "";
  }
}

export function savedCloudSecret(): string {
  try {
    return localStorage.getItem(CLOUD_SECRET_KEY) || "";
  } catch {
    return "";
  }
}

function setState(next: CloudState) {
  connState = next;
  emitCloud();
}

// ---------- Entrega do chat ----------
// O relay esquece quem está conectado depois de uns 10 s sem movimento e recusa as mensagens
// ("Não autenticado."). Por isso: um sinal a cada 5 s, reconexão quando ele esquece, e cada
// mensagem fica na fila até o relay devolvê-la, que é a prova de que chegou.
const HEARTBEAT = 5000;
const attempts = new Map<string, number>();

function outbox(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function saveOutbox(ids: string[]) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(ids.slice(-100)));
  } catch {
    /* ignora */
  }
  emitCloud();
}

/** Mensagens que ainda não chegaram ao relay. */
export function pendingChatIds(): string[] {
  return outbox();
}

function delivered(ids: string[]) {
  const before = outbox();
  const after = before.filter((id) => !ids.includes(id));
  if (after.length !== before.length) saveOutbox(after);
}

function reconnectNow(socket: WebSocket) {
  if (ws !== socket) return;
  const { onclose } = socket;
  try {
    socket.close();
  } catch {
    /* ignora */
  }
  // Conexão morta pode levar minutos para avisar que fechou: não esperamos.
  onclose?.call(socket, new CloseEvent("close"));
}

async function postChat(msg: ChatMessage) {
  const socket = ws;
  const tries = attempts.get(msg.id) || 0;
  if (!socket || !cloudConnected() || tries >= 5) return;
  attempts.set(msg.id, tries + 1);
  const dataUrl = msg.mediaType === "image" ? await loadBlobDataUrl(`chat-${msg.id}`) : null;
  if (ws !== socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ t: "chat-post", msg, dataUrl }));
  window.setTimeout(() => {
    if (outbox().includes(msg.id)) reconnectNow(socket);
  }, dataUrl ? 45000 : 6000);
}

function flushOutbox() {
  const ids = outbox();
  if (ids.length) for (const msg of listChat().filter((m) => ids.includes(m.id))) void postChat(msg);
}

function scheduleReconnect(secret: string, delay = 10000) {
  if (!wantConnection || reconnectTimer !== null) return;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (wantConnection && connState !== "on") {
      void openSocket(secret);
    }
  }, delay);
}

function normalizeHost(input: string): string {
  let h = input.trim().replace(/^wss?:\/\//, "").replace(/\/+$/, "");
  return h;
}

async function openSocket(secret: string): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (err: string | null) => {
      if (!settled) {
        settled = true;
        resolve(err);
      }
    };
    try {
      const socket = new WebSocket(`wss://${workerHost}/ws`);
      ws = socket;
      setState("connecting");
      let wasOn = false;
      let waitingPong = false;
      const beat = () => {
        if (!wasOn || socket.readyState !== WebSocket.OPEN) return;
        if (waitingPong) return reconnectNow(socket);
        waitingPong = true;
        socket.send(JSON.stringify({ t: "ping" }));
        // O ping responde até para quem foi esquecido; este aqui volta com erro nesse caso.
        socket.send(JSON.stringify({ t: "check" }));
      };
      const heartbeat = window.setInterval(beat, HEARTBEAT);
      // Em segundo plano o navegador atrasa o sinal; ao voltar para a aba, confere na hora.
      const onVisible = () => {
        if (document.visibilityState === "visible" && !waitingPong) beat();
      };
      document.addEventListener("visibilitychange", onVisible);

      const timeout = window.setTimeout(() => {
        try {
          socket.close();
        } catch {
          /* ignora */
        }
        if (connState !== "on") setState("off");
        done("Anfitrião online inalcançável. Confira a URL.");
      }, 12000);

      socket.onopen = () => {
        socket.send(JSON.stringify({ t: "hello", secret, user: identity }));
      };

      socket.onmessage = async (event) => {
        if (ws !== socket) return;
        waitingPong = false;
        let msg: any;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (msg.t === "welcome") {
          window.clearTimeout(timeout);
          cloudAuthed = msg.authed !== false;
          for (const m of (msg.chat || []) as any[]) {
            await mergeChatMessage(
              {
                id: String(m.id),
                userId: String(m.userId || m.user_id || ""),
                fullName: String(m.fullName || m.full_name || "Equipe"),
                content: String(m.content || ""),
                mediaUrl: m.mediaUrl || m.media_url ? String(m.mediaUrl || m.media_url) : null,
                mediaType: m.mediaType === "video" || m.media_type === "video" ? "video" : m.mediaType === "image" || m.media_type === "image" ? "image" : null,
                createdAt: String(m.createdAt || m.created_at || new Date().toISOString()),
              } as ChatMessage,
              m.dataUrl ?? null
            );
          }
          for (const g of (msg.gallery || []) as any[]) {
            await mergeGalleryItem(
              {
                id: String(g.id),
                userId: String(g.userId || g.user_id || ""),
                fullName: String(g.fullName || g.full_name || "Equipe"),
                content: String(g.content || ""),
                mediaUrl: g.mediaUrl || g.media_url ? String(g.mediaUrl || g.media_url) : "",
                mediaType: g.mediaType === "video" || g.media_type === "video" ? "video" : "image",
                createdAt: String(g.createdAt || g.created_at || new Date().toISOString()),
              } as LocalGalleryItem,
              g.dataUrl ?? null
            );
          }
          window.dispatchEvent(new CustomEvent("unicfilm:gallery"));
          for (const entry of (msg.meta || []) as any[]) {
            if (entry && entry.key) {
              let tags: string[] = [];
              try {
                tags = typeof entry.tags === "string" ? JSON.parse(entry.tags) : entry.tags || [];
              } catch {
                tags = [];
              }
              applyRemoteMeta(String(entry.key), {
                title: entry.title || undefined,
                tags,
                updatedAt: Number(entry.updatedAt || entry.updated_at) || 0,
              });
            }
          }
          if (ws !== socket) return;
          wasOn = true;
          setState("on");
          done(null);
          delivered(((msg.chat || []) as any[]).map((m) => String(m.id)));
          flushOutbox();
        } else if (msg.t === "chat-new" && msg.msg) {
          const m = msg.msg;
          delivered([String(m.id)]);
          await mergeChatMessage(
            {
              id: String(m.id),
              userId: String(m.userId || ""),
              fullName: String(m.fullName || "Equipe"),
              content: String(m.content || ""),
              mediaUrl: m.mediaUrl ? String(m.mediaUrl) : null,
              mediaType: m.mediaType === "video" ? "video" : m.mediaType === "image" ? "image" : null,
              createdAt: String(m.createdAt || new Date().toISOString()),
            } as ChatMessage,
            m.dataUrl ?? null
          );
        } else if (msg.t === "gallery-new" && msg.item) {
          const g = msg.item;
          await mergeGalleryItem(
            {
              id: String(g.id),
              userId: String(g.userId || ""),
              fullName: String(g.fullName || "Equipe"),
              content: String(g.content || ""),
              mediaUrl: g.mediaUrl ? String(g.mediaUrl) : "",
              mediaType: g.mediaType === "video" ? "video" : "image",
              createdAt: String(g.createdAt || new Date().toISOString()),
            } as LocalGalleryItem,
            g.dataUrl ?? null
          );
          window.dispatchEvent(new CustomEvent("unicfilm:gallery"));
        } else if (msg.t === "meta-new" && msg.key) {
          applyRemoteMeta(String(msg.key), (msg.meta || {}) as MediaMeta);
        } else if (msg.t === "clients") {
          cloudClients = Array.isArray(msg.clients) ? msg.clients : [];
          emitCloud();
        } else if (msg.t === "pong") {
          /* vivo */
        } else if (msg.t === "error" && connState === "on" && msg.message === "Não autenticado.") {
          reconnectNow(socket);
        } else if (msg.t === "error" && connState !== "on") {
          window.clearTimeout(timeout);
          try {
            socket.close();
          } catch {
            /* ignora */
          }
          setState("off");
          done(String(msg.message || "Erro do relay."));
        }
      };

      socket.onerror = () => {
        window.clearTimeout(timeout);
        if (ws === socket && connState !== "on") {
          setState("off");
          done("Não foi possível alcançar o relay. Confira a URL.");
        }
      };

      socket.onclose = () => {
        window.clearTimeout(timeout);
        window.clearInterval(heartbeat);
        document.removeEventListener("visibilitychange", onVisible);
        // Aviso atrasado de uma conexão antiga não derruba a nova.
        if (ws !== socket) return done("Conexão substituída.");
        ws = null;
        cloudClients = [];
        cloudAuthed = false;
        if (wantConnection) {
          setState("off");
          scheduleReconnect(secret, wasOn ? 500 : 10000);
        } else {
          setState("off");
        }
      };
    } catch {
      done("Não foi possível abrir a conexão.");
    }
  });
}

export async function cloudConnect(
  host: string,
  secret: string,
  user: { id: string; name: string }
): Promise<string | null> {
  cloudDisconnect(false);
  workerHost = normalizeHost(host) || DEFAULT_CLOUD_HOST;
  identity = { id: user.id, name: user.name };
  wantConnection = true;
  // Segredo vazio = convidado (só conversa). Com código = acesso total.
  try {
    localStorage.setItem(CLOUD_HOST_KEY, workerHost);
    if (secret.trim()) localStorage.setItem(CLOUD_SECRET_KEY, secret.trim());
  } catch {
    /* ignora */
  }
  return openSocket(secret.trim());
}

export function cloudDisconnect(emit = true) {
  wantConnection = false;
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (ws) {
    try {
      ws.close();
    } catch {
      /* ignora */
    }
    ws = null;
  }
  cloudClients = [];
  if (emit) setState("off");
}

// Troca o código da equipe no relay (só admin, precisa estar conectado).
export function cloudAdminRotate(adminSecret: string, newSecret: string): Promise<string | null> {
  if (!cloudConnected() || !ws) return Promise.resolve("Conecte-se ao relay primeiro.");
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", () => {});
      resolve("Sem resposta do relay.");
    }, 12000);
    const onMsg = (event: MessageEvent) => {
      let msg: any;
      try {
        msg = JSON.parse(String((event as MessageEvent).data));
      } catch {
        return;
      }
      if (msg.t === "secret-rotated") {
        window.clearTimeout(timer);
        ws?.removeEventListener("message", onMsg as EventListener);
        resolve(null);
      } else if (msg.t === "error") {
        window.clearTimeout(timer);
        ws?.removeEventListener("message", onMsg as EventListener);
        resolve(String(msg.message || "Erro."));
      }
    };
    // Ouve direto no socket (resposta vem fora do fluxo do app).
    try {
      (ws as unknown as { addEventListener: (t: string, f: (e: Event) => void) => void }).addEventListener("message", onMsg as (e: Event) => void);
    } catch {
      window.clearTimeout(timer);
      resolve("Conexão indisponível.");
      return;
    }
    ws?.send(JSON.stringify({ t: "admin-rotate-secret", adminSecret, newSecret }));
  });
}

// Envia mensagem já salva localmente para o relay espalhar (imagem ≤8MB; vídeo só metadados).
export function forwardChatToCloud(msg: ChatMessage) {
  // Sem conexão, sai sozinha quando ela voltar.
  saveOutbox([...outbox(), msg.id]);
  void postChat(msg);
}

// Envia título/tags de uma imagem para a equipe.
export function forwardMetaToCloud(key: string, meta: MediaMeta) {
  if (!cloudConnected() || !ws) return;
  try {
    ws.send(JSON.stringify({ t: "meta-set", key, meta }));
  } catch {
    /* ignora */
  }
}

// Envia item da galeria já publicado localmente (imagem ≤8MB; vídeo só metadados).
export function forwardGalleryToCloud(item: LocalGalleryItem) {
  if (!cloudConnected() || !ws) return;
  void (async () => {
    let dataUrl: string | null = null;
    if (item.mediaType === "image") {
      dataUrl = await loadBlobDataUrl(`gallery-${item.id}`);
    }
    ws?.send(JSON.stringify({ t: "gallery-publish", item, dataUrl }));
  })();
}

export { CLOUD_SECRET_KEY };
