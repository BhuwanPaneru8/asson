-- Gift cards: sold at a till, spent at tills and online. The unspent balance is a liability, not revenue.
-- Existing orders, tenders, returns and closings are untouched: the two new amounts default to 0.

-- CreateEnum
CREATE TYPE "GiftCardStatus" AS ENUM ('ACTIVE', 'BLOCKED', 'VOID');

-- CreateEnum
CREATE TYPE "GiftCardEntryKind" AS ENUM ('SOLD', 'SPENT', 'RETURNED', 'VOIDED');

-- AlterEnum
ALTER TYPE "RefundMethod" ADD VALUE 'GIFT_CARD';

-- AlterEnum
ALTER TYPE "TenderMethod" ADD VALUE 'GIFT_CARD';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "giftCardAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Return" ADD COLUMN     "giftCardAmount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "GiftCard" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "codeHash" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "initialValue" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "status" "GiftCardStatus" NOT NULL DEFAULT 'ACTIVE',
    "paidBy" "TenderMethod" NOT NULL,
    "paidRef" TEXT,
    "tendered" INTEGER,
    "storeId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "soldById" TEXT NOT NULL,
    "buyerName" TEXT,
    "buyerPhone" TEXT,
    "clientRef" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GiftCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GiftCardEntry" (
    "id" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "kind" "GiftCardEntryKind" NOT NULL,
    "delta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "orderId" TEXT,
    "returnId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GiftCardEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GiftCard_number_key" ON "GiftCard"("number");

-- CreateIndex
CREATE UNIQUE INDEX "GiftCard_codeHash_key" ON "GiftCard"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "GiftCard_clientRef_key" ON "GiftCard"("clientRef");

-- CreateIndex
CREATE INDEX "GiftCard_shiftId_idx" ON "GiftCard"("shiftId");

-- CreateIndex
CREATE INDEX "GiftCard_storeId_createdAt_idx" ON "GiftCard"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "GiftCard_createdAt_idx" ON "GiftCard"("createdAt");

-- CreateIndex
CREATE INDEX "GiftCardEntry_cardId_createdAt_idx" ON "GiftCardEntry"("cardId", "createdAt");

-- CreateIndex
CREATE INDEX "GiftCardEntry_orderId_idx" ON "GiftCardEntry"("orderId");

-- CreateIndex
CREATE INDEX "GiftCardEntry_returnId_idx" ON "GiftCardEntry"("returnId");

-- CreateIndex
CREATE INDEX "GiftCardEntry_createdAt_idx" ON "GiftCardEntry"("createdAt");

-- AddForeignKey
ALTER TABLE "GiftCard" ADD CONSTRAINT "GiftCard_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftCard" ADD CONSTRAINT "GiftCard_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftCardEntry" ADD CONSTRAINT "GiftCardEntry_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "GiftCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftCardEntry" ADD CONSTRAINT "GiftCardEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftCardEntry" ADD CONSTRAINT "GiftCardEntry_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "Return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------- rules the app can't be trusted to keep on its own ----------

ALTER TABLE "GiftCard" ADD CONSTRAINT "GiftCard_value_check" CHECK ("initialValue" > 0 AND "balance" >= 0 AND "balance" <= "initialValue");
-- a card can't be bought with a card or store credit (compared as text: the enum value is new in this transaction)
ALTER TABLE "GiftCard" ADD CONSTRAINT "GiftCard_paidBy_check" CHECK ("paidBy"::text NOT IN ('GIFT_CARD', 'VOUCHER'));
ALTER TABLE "GiftCard" ADD CONSTRAINT "GiftCard_void_check" CHECK ("status" <> 'VOID' OR ("balance" = 0 AND "voidedAt" IS NOT NULL));
ALTER TABLE "GiftCardEntry" ADD CONSTRAINT "GiftCardEntry_sign_check" CHECK (
  ("kind" IN ('SOLD', 'RETURNED') AND "delta" > 0) OR ("kind" IN ('SPENT', 'VOIDED') AND "delta" < 0));
ALTER TABLE "Order" ADD CONSTRAINT "Order_giftCardAmount_check" CHECK ("giftCardAmount" >= 0 AND "giftCardAmount" <= "total");
ALTER TABLE "Return" ADD CONSTRAINT "Return_giftCardAmount_check" CHECK ("giftCardAmount" >= 0 AND "giftCardAmount" <= "refundAmount");

-- the ledger is append-only (like the cash book)
CREATE OR REPLACE FUNCTION gift_card_entry_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'GiftCardEntry is append-only (% blocked)', TG_OP; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER gift_card_entry_no_update BEFORE UPDATE OR DELETE ON "GiftCardEntry" FOR EACH ROW EXECUTE FUNCTION gift_card_entry_append_only();

-- at commit, a card's balance must equal the sum of its entries
CREATE OR REPLACE FUNCTION gift_card_balance_check() RETURNS trigger AS $$
DECLARE card TEXT; bal INTEGER; total BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'GiftCard' THEN card := NEW."id"; ELSE card := NEW."cardId"; END IF;
  SELECT "balance" INTO bal FROM "GiftCard" WHERE "id" = card;
  SELECT COALESCE(SUM("delta"), 0) INTO total FROM "GiftCardEntry" WHERE "cardId" = card;
  IF bal IS DISTINCT FROM total THEN RAISE EXCEPTION 'Gift card % balance % does not match its entries (%)', card, bal, total; END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER gift_card_balance AFTER INSERT OR UPDATE OF "balance" ON "GiftCard" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gift_card_balance_check();
CREATE CONSTRAINT TRIGGER gift_card_entry_balance AFTER INSERT ON "GiftCardEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gift_card_balance_check();
