import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import type { HistoryType } from "@/lib/history";
import { onGenerationFinished, useGenerations, type Generation } from "@/lib/generations";

const order = { running: 0, queued: 1, sending: 2, done: 3, failed: 3 };
const byProgress = (a: Generation, b: Generation) => order[a.state] - order[b.state] || a.createdAt.localeCompare(b.createdAt);

/** O que esta ferramenta está gerando, primeiro a que está mais perto de ficar pronta, e o aviso de quando termina. */
export function useToolGenerations(type: HistoryType, onFinished: (item: Generation) => void) {
  const { user } = useAuth();
  const callback = useRef(onFinished);
  callback.current = onFinished;
  const userId = user?.id;

  useEffect(
    () => onGenerationFinished((item) => item.type === type && item.userId === userId && callback.current(item)),
    [type, userId],
  );

  const active = useGenerations().filter((item) => item.type === type && item.userId === userId && item.state !== "failed").sort(byProgress);
  return { active, sending: active.some((item) => item.state === "sending") };
}
