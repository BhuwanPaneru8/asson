"use client";

import { useActionState, useState } from "react";
import { giftCardBalance } from "@/actions/gift-cards";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useT } from "@/components/site/i18n-provider";
import { formatPrice } from "@/lib/utils";

export function GiftCardBalance() {
  const [state, action, pending] = useActionState(giftCardBalance, undefined);
  const { t } = useT();
  const [code, setCode] = useState("");
  return (
    <form action={action} className="mt-8 space-y-4">
      {state?.error && <p role="alert" className="bg-danger-soft p-3 text-[14px] text-danger">{state.error}</p>}
      {state?.balance !== undefined && (
        <p role="status" className="border border-line bg-white p-5 text-center text-[14px]"><span className="text-muted">{state.card}</span><span className="mt-1 block text-[28px] font-semibold tabular-nums">{formatPrice(state.balance)}</span>{t("gc.left")}</p>
      )}
      <Field label={t("gc.code")}><Input name="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} required /></Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t("gc.check")}</Button>
    </form>
  );
}
