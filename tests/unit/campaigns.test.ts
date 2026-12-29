import { describe, expect, it } from "vitest";
import { inSendWindow, renderCampaign, smsParts } from "@/lib/campaigns-shared";

describe("campaign messages", () => {
  it("fills in the first name and code, literally", () => {
    expect(renderCampaign("Hi {name}, use {code}", { name: "Sita Rai", code: "A$&B" })).toBe("Hi Sita, use A$&B");
    expect(renderCampaign("Hi {name}", { name: null })).toBe("Hi there");
  });
  it("counts SMS the way networks bill them", () => {
    expect(smsParts("a".repeat(160)).parts).toBe(1);
    expect(smsParts("a".repeat(161)).parts).toBe(2);
    expect(smsParts("a".repeat(307)).parts).toBe(3);
    expect(smsParts("€".repeat(81)).parts).toBe(2); // counts double
    expect(smsParts("नमस्ते")).toMatchObject({ plain: false, parts: 1 });
    expect(smsParts("न".repeat(71)).parts).toBe(2);
    expect(smsParts("It’s").plain).toBe(false); // a curly quote silently more than halves the space
  });
  it("sends from 10:00 until 19:00 in Nepal", () => {
    const at = (t: string) => inSendWindow(new Date(`2026-12-30T${t}:00+05:45`));
    expect([at("09:59"), at("10:00"), at("18:59"), at("19:00"), at("00:30")]).toEqual([false, true, true, false, false]);
  });
});
