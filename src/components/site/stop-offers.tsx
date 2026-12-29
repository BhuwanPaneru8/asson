"use client";

import { useState, useTransition } from "react";
import { stopOffers } from "@/actions/offers";
import { Button } from "@/components/ui/button";
import { useT } from "./i18n-provider";

export function StopOffers({ token, phone, stopped }: { token: string; phone: string; stopped: boolean }) {
  const { t } = useT();
  const [done, setDone] = useState(stopped);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <h1 className="font-display text-4xl">{t(done ? "stop.doneTitle" : "stop.title")}</h1>
      <p role="status" className="mt-3 text-[15px] text-ink-soft">{t(done ? "stop.done" : "stop.body", { phone })}</p>
      {failed && <p role="alert" className="mt-3 text-[14px] text-danger">{t("stop.failed")}</p>}
      {!done && <Button size="lg" className="mt-6" loading={pending} onClick={() => start(async () => { const r = await stopOffers(token); setDone(r.ok); setFailed(!r.ok); })}>{t("stop.button")}</Button>}
    </>
  );
}
