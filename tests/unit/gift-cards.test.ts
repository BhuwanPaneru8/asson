import { describe, expect, it } from "vitest";
import { amountDue, CODE_ALPHABET, CODE_LENGTH, formatCode, giftCardNo, maskedCard, normaliseCode, parseGiftCardNo, payable } from "@/lib/gift-card-shared";
import { forgive, rateLimit } from "@/lib/rate-limit";
import { store } from "@/lib/config";
import { localise } from "@/lib/i18n";

describe("gift card codes", () => {
  it("are too long to guess and leave out letters that look alike", () => {
    expect(CODE_LENGTH * Math.log2(CODE_ALPHABET.length)).toBeGreaterThan(75);
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("are read however they're typed, and anything that can't be a code is refused", () => {
    expect(normaliseCode(" abcd-efgh jkmn-pqrs ")).toBe("ABCDEFGHJKMNPQRS");
    expect(formatCode("ABCDEFGHJKMNPQRS")).toBe("ABCD-EFGH-JKMN-PQRS");
    for (const bad of ["", "ABCD", "ABCD-EFGH-JKMN-PQR0", "ABCD-EFGH-JKMN-PQRS-T", "GC-000012"]) expect(normaliseCode(bad)).toBeNull();
  });

  it("the card's number is separate from the code, and the masked form shows only the last four characters", () => {
    expect(giftCardNo(12)).toBe("GC-000012");
    expect([parseGiftCardNo("GC-000012"), parseGiftCardNo("gc12"), parseGiftCardNo("12"), parseGiftCardNo("ABC")]).toEqual([12, 12, 12, null]);
    expect(maskedCard({ number: 12, last4: "PQRS" })).toBe("GC-000012 ••••PQRS");
  });
});

describe("what's left to pay", () => {
  it("is the total less the gift card, and nothing once paid; orders without one are unchanged", () => {
    expect(payable({ total: 250_000, giftCardAmount: 0 })).toBe(250_000);
    expect(payable({ total: 250_000, giftCardAmount: 100_000 })).toBe(150_000);
    expect(amountDue({ total: 250_000, giftCardAmount: 100_000, paymentStatus: "PENDING" })).toBe(150_000);
    expect(amountDue({ total: 250_000, giftCardAmount: 0, paymentStatus: "PAID" })).toBe(0);
  });
});

it("the owner's limit is Rs 10,000 a card", () => expect(store.giftCards.maxValue).toBe(1_000_000));

it("a limit that forgives successes only counts failures", () => {
  const key = `t:${Math.random()}`;
  for (let i = 0; i < 10; i++) { expect(rateLimit(key, 2, 60_000)).toBe(true); forgive(key); }
  expect([rateLimit(key, 2, 60_000), rateLimit(key, 2, 60_000), rateLimit(key, 2, 60_000)]).toEqual([true, true, false]);
});

it("shoppers reading Nepali get gift card errors in Nepali", () => {
  for (const m of ["We don't recognise that gift card code. Please check it and try again.", "This gift card is blocked. Please contact us.", "This gift card has nothing left on it.", "This gift card has just been used. Check its balance and try again."]) expect(localise("ne", m)).not.toBe(m);
});
