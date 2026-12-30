"use client";

import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn, formatPrice } from "@/lib/utils";
import { useT } from "@/components/site/i18n-provider";

export type SizeOption = { size: string; stock: number };

/** Phones: pick a size from the bar at the bottom, wherever you are on the page, and add it from the same place. */
export function SizeSheet({ open, onClose, name, color, price, sizes, value, usual, onPick, onAdd, pending }: {
  open: boolean; onClose: () => void; name: string; color?: string; price: number; sizes: SizeOption[]; value: string | null; usual?: string | null;
  onPick: (size: string) => void; onAdd: () => void; pending: boolean;
}) {
  const { t } = useT();
  const chosen = sizes.find((s) => s.size === value);
  return (
    <Sheet open={open} onClose={onClose} side="bottom" title={t("pp.selectSize")} footer={
      <div className="p-4"><Button size="lg" className="w-full" onClick={onAdd} loading={pending} disabled={!chosen || chosen.stock <= 0}>{chosen && chosen.stock <= 0 ? t("pc.soldOut") : t("pp.add")}</Button></div>
    }>
      <div className="p-5">
        <p className="text-[14.5px] font-medium">{name}</p>
        <p className="mt-0.5 text-[13.5px] text-muted">{formatPrice(price)}{color ? ` · ${color}` : ""}</p>
        <div className="mt-4 grid grid-cols-4 gap-x-2 gap-y-3" role="group" aria-label={t("f.size")}>
          {sizes.map((s) => {
            const oos = s.stock <= 0, on = value === s.size;
            return (
              <button key={s.size} type="button" disabled={oos} aria-pressed={on} onClick={() => onPick(s.size)}
                aria-label={`${t("f.sizeChip", { s: s.size })}${oos ? t("pp.ariaSoldOut") : s.stock <= 3 ? t("pp.ariaLeft", { n: s.stock }) : ""}`}
                className={cn("relative h-12 border text-[14.5px] font-medium", on ? "border-ink bg-ink text-white" : oos ? "border-line bg-cloud/50 text-muted line-through" : "border-line bg-white")}>
                {s.size}
                {!oos && s.stock <= 3 && <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-warn px-1 text-[9.5px] font-semibold uppercase leading-4 text-white">{t("pp.left", { n: s.stock })}</span>}
              </button>
            );
          })}
        </div>
        {usual && <p className="mt-4 text-[13px] text-ink-soft">{t("pp.usual", { size: usual })}</p>}
      </div>
    </Sheet>
  );
}
