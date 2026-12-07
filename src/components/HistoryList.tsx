import { useEffect, useState } from "react";
import { Clock, Copy, Download, FileText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { confirmAction } from "@/components/ConfirmDialog";
import FullscreenViewer from "@/components/FullscreenViewer";
import { useAuth } from "@/contexts/AuthContext";
import { HISTORY_TYPES, loadLocalHistory, removeLocalHistoryItem, subscribeHistory, type HistoryType, type LocalHistoryItem } from "@/lib/history";
import { loadBlobUrl } from "@/lib/mediaCache";
import { downloadOriginalMedia } from "@/lib/sharedMedia";
import { fetchTranscript } from "@/lib/unicAI";

const kindOf = (type: HistoryType) =>
  type === "video" ? "video" : type === "transcription" ? "text" : type === "narration" || type === "audio" || type === "sfx" ? "audio" : "image";
const extensions = { image: "png", video: "mp4", audio: "mp3", text: "txt" };
const action = "rounded-lg border border-white/10 p-2 text-white/40 transition-colors hover:border-orange/40 hover:text-orange shrink-0";

export default function HistoryList({ types }: { types: HistoryType[] }) {
  const { user } = useAuth();
  const [items, setItems] = useState<LocalHistoryItem[]>([]);
  const [open, setOpen] = useState<LocalHistoryItem | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const wanted = types.join();

  useEffect(() => {
    if (!user) return;
    let current = 0;
    const load = async () => {
      const turn = ++current;
      const list = (wanted.split(",") as HistoryType[])
        .flatMap((type) => loadLocalHistory(user.id, type))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      // Imagens antigas têm cópia neste navegador, porque o link original expira.
      const resolved = await Promise.all(
        list.map(async (item) => (item.type === "image" ? { ...item, url: (await loadBlobUrl(`img-${item.id}`)) ?? item.url } : item)),
      );
      if (turn === current) setItems(resolved);
    };
    void load();
    const off = subscribeHistory(() => void load());
    return () => {
      current = -1;
      off();
    };
  }, [user, wanted]);

  const remove = async (item: LocalHistoryItem) => {
    if (!user || !(await confirmAction({ title: "Apagar este item?", description: "Ele sai do seu histórico." }))) return;
    removeLocalHistoryItem(user.id, item.type, item.id);
  };

  const readText = async (item: LocalHistoryItem) => {
    try {
      const text = texts[item.id] ?? (await fetchTranscript(item.url));
      setTexts((all) => ({ ...all, [item.id]: text }));
      return text;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o texto.");
      return null;
    }
  };

  const download = async (item: LocalHistoryItem) => {
    const name = `unicfilm-${item.type}.${extensions[kindOf(item.type)]}`;
    if (item.type !== "transcription") return downloadOriginalMedia(item.url, name);
    const text = await readText(item);
    if (text === null) return;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    await downloadOriginalMedia(url, name);
    URL.revokeObjectURL(url);
  };

  const copy = async (item: LocalHistoryItem) => {
    const text = item.type === "transcription" ? await readText(item) : item.prompt;
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Texto copiado.");
    } catch {
      toast.error("O navegador não deixou copiar.");
    }
  };

  if (items.length === 0) {
    return (
      <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 text-center text-white/30">
        <Clock className="h-8 w-8 opacity-40" />
        <p className="text-xs">O que você gerar aparecerá aqui.</p>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const kind = kindOf(item.type);
          return (
            <article key={item.id} className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[hsl(var(--surface))]">
              <div className="flex aspect-video items-center justify-center overflow-hidden bg-black/30">
                {kind === "image" && (
                  <button type="button" onClick={() => setOpen(item)} className="h-full w-full cursor-zoom-in" title="Ver em tela cheia">
                    <img src={item.url} alt={item.prompt || HISTORY_TYPES[item.type]} loading="lazy" className="h-full w-full object-contain" />
                  </button>
                )}
                {kind === "video" && <video src={item.url} controls preload="metadata" className="h-full w-full" />}
                {kind === "audio" && <audio src={item.url} controls preload="none" className="w-full px-4" />}
                {kind === "text" &&
                  (texts[item.id] ? (
                    <p className="h-full w-full overflow-y-auto whitespace-pre-wrap p-4 text-xs text-white/70">{texts[item.id]}</p>
                  ) : (
                    <button type="button" onClick={() => void readText(item)} className="flex items-center gap-2 text-sm text-orange">
                      <FileText className="h-4 w-4" /> Ver texto
                    </button>
                  ))}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-orange">{HISTORY_TYPES[item.type]}</span>
                  <span className="text-white/30">
                    {new Date(item.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <div className="mt-auto flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-xs text-white/60" title={item.prompt}>{item.prompt || item.engine}</p>
                  {(item.prompt || kind === "text") && (
                    <button type="button" onClick={() => void copy(item)} className={action} aria-label="Copiar texto" title="Copiar texto">
                      <Copy className="h-4 w-4" />
                    </button>
                  )}
                  <button type="button" onClick={() => void download(item)} className={action} aria-label="Baixar" title="Baixar">
                    <Download className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => void remove(item)} className={`${action} hover:border-red-400/40 hover:text-red-400`} aria-label="Apagar" title="Apagar">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {open && <FullscreenViewer url={open.url} type="image" fileName={`unicfilm-${open.type}.png`} onClose={() => setOpen(null)} />}
    </>
  );
}
