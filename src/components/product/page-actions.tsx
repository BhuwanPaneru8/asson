"use client";

import { ChevronLeft, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/components/site/i18n-provider";

const round = "pointer-events-auto h-10 w-10 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur transition active:scale-95";

/**
 * On the product photo, phones only: share (the phone's own sheet: WhatsApp, Viber, Messages) and, in the installed
 * app, which has no browser buttons, a way back.
 */
export function PageActions({ name, path, backHref }: { name: string; path: string; backHref: string }) {
  const { t } = useT();
  const router = useRouter();
  const share = async () => {
    const url = `${location.origin}${path}`;
    try {
      if (navigator.share) return await navigator.share({ title: name, url });
      await navigator.clipboard.writeText(url);
      toast.success(t("pp.linkCopied"));
    } catch { /* they closed the share sheet */ }
  };
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex md:hidden">
      <button type="button" onClick={() => (history.length > 1 ? router.back() : router.push(backHref))} className={`${round} hidden [@media(display-mode:standalone)]:flex`} aria-label={t("pp.back")}>
        <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
      </button>
      <button type="button" onClick={share} className={`${round} ml-auto flex`} aria-label={t("pp.share", { name })}>
        <Share2 className="h-[18px] w-[18px]" strokeWidth={1.8} />
      </button>
    </div>
  );
}
