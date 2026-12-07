import type { GptEffortLevel } from "@/lib/unicAI";

const levels: { id: GptEffortLevel; name: string }[] = [
  { id: "medio", name: "Médio" },
  { id: "alto", name: "Alto" },
];

/** Esforço do GPT Image 2.6: só médio ou alto, porque cada imagem é cobrada. */
export default function GptEffort({ value, onChange, disabled }: { value: GptEffortLevel; onChange: (value: GptEffortLevel) => void; disabled?: boolean }) {
  return (
    <div>
      <span className="block text-xs font-semibold tracking-wider text-[hsl(var(--text-secondary))] mb-3 uppercase">Esforço do GPT Image 2.6</span>
      <div className="grid grid-cols-2 gap-2">
        {levels.map((level) => (
          <button
            key={level.id}
            type="button"
            onClick={() => onChange(level.id)}
            disabled={disabled}
            aria-pressed={value === level.id}
            className={`py-2.5 rounded-xl text-xs font-bold transition-all disabled:cursor-not-allowed ${value === level.id ? "bg-white text-black" : "bg-white/5 text-white/50 hover:text-white"}`}
          >
            {level.name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-[hsl(var(--text-dim))]">Até 1500 px. Cobrado por imagem; o alto custa mais.</p>
    </div>
  );
}
