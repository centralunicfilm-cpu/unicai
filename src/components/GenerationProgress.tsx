import { useEffect, useState } from "react";
import { estimatePercent, type Generation } from "@/lib/generations";

const steps = {
  video: ["Lendo o seu roteiro", "Montando a cena", "Posicionando a câmera", "Ajustando a luz", "Animando os movimentos", "Juntando os quadros", "Cuidando do som", "Dando os toques finais"],
  audio: ["Ouvindo a sua ideia", "Criando as camadas de som", "Ajustando o volume", "Dando os toques finais"],
  image: ["Lendo a sua ideia", "Rascunhando a composição", "Escolhendo as cores", "Ajustando a luz", "Pintando os detalhes", "Dando os toques finais"],
};

export function useProgress(item: Generation) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(timer);
  }, []);
  const percent = estimatePercent(item, now);
  const list = steps[item.type === "video" ? "video" : item.type === "sfx" ? "audio" : "image"];
  const late = !!item.startedAt && now - item.startedAt > Math.max(item.expected * 3, 60) * 1000;
  const label =
    item.state === "sending"
      ? "Enviando o pedido"
      : item.state === "queued"
        ? `Na fila, posição ${item.position}`
        : late
          ? "Demorando mais que o normal, mas continua gerando"
          : list[Math.min(list.length - 1, Math.floor((percent / 96) * list.length))];
  return { percent, label };
}

/** Animação da área de resultado. Precisa de um pai com position: relative. */
export default function GenerationProgress({ item, others = 0 }: { item: Generation; others?: number }) {
  const { percent, label } = useProgress(item);
  const running = item.state === "running";
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 overflow-hidden bg-[#0B0B0D] px-6 text-center">
      <div className="generation-glow absolute inset-0 motion-reduce:animate-none" aria-hidden="true" />
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="5" className="text-white/10" />
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={running ? `${Math.max(percent, 2)} 100` : "18 82"}
            className={running ? "text-orange transition-all duration-300" : "origin-center animate-spin text-orange/60 [animation-duration:2.5s]"}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-display text-3xl tabular-nums text-white">
          {running ? `${percent}%` : item.state === "queued" ? `${item.position}º` : ""}
        </span>
      </div>
      <div className="relative space-y-2">
        <p className="text-sm font-semibold text-white" role="status">{label}</p>
        <p className="mx-auto max-w-sm truncate text-xs text-white/40">{item.prompt || item.engine}</p>
        <p className="text-xs text-white/40">
          {others > 0 ? `Mais ${others} ${others === 1 ? "geração" : "gerações"} em andamento. ` : ""}Pode sair desta página, avisamos quando ficar pronto.
        </p>
      </div>
    </div>
  );
}
