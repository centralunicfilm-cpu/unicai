import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Question {
  title: string;
  description: string;
  action?: string;
}

let ask: ((question: Question, answer: (yes: boolean) => void) => void) | null = null;

/** Pergunta antes de apagar, no visual do site. Responde true só se a pessoa confirmar. */
export function confirmAction(question: Question): Promise<boolean> {
  return new Promise((resolve) => (ask ? ask(question, resolve) : resolve(false)));
}

export default function ConfirmDialog() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<{ question: Question; answer: (yes: boolean) => void } | null>(null);

  useEffect(() => {
    ask = (question, answer) => {
      setCurrent({ question, answer });
      setOpen(true);
    };
    return () => {
      ask = null;
    };
  }, []);

  const close = (yes: boolean) => {
    current?.answer(yes);
    setOpen(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && close(false)}>
      <AlertDialogContent className="max-w-sm rounded-3xl border-white/10 bg-[hsl(var(--surface))] p-7">
        <AlertDialogHeader className="items-center space-y-3 sm:text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-red-400">
            <Trash2 className="h-5 w-5" />
          </span>
          <AlertDialogTitle className="font-sans text-lg font-semibold tracking-normal text-white">{current?.question.title}</AlertDialogTitle>
          <AlertDialogDescription className="break-words text-sm text-white/50">{current?.question.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 grid grid-cols-2 gap-3 sm:space-x-0">
          <AlertDialogCancel className="mt-0 h-11 rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10 hover:text-white">Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => close(true)} className="h-11 rounded-xl bg-red-500 font-semibold text-white hover:bg-red-600">
            {current?.question.action ?? "Apagar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
