-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "deliveryAmount" INTEGER NOT NULL DEFAULT 0,
    "method" "RefundMethod" NOT NULL,
    "reference" TEXT,
    "voucherCode" TEXT,
    "note" TEXT,
    "recordedById" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Refund_orderId_key" ON "Refund"("orderId");

-- CreateIndex
CREATE INDEX "Refund_createdAt_idx" ON "Refund"("createdAt");

-- CreateIndex
CREATE INDEX "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A refund says how the money went back, how much, who sent it and who approved it, and never changes afterwards.
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount" CHECK ("amount" > 0 AND "deliveryAmount" >= 0 AND "deliveryAmount" <= "amount");
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_method" CHECK ("method" NOT IN ('CASH', 'EXCHANGE')); -- cash goes back at a till, from a counted drawer
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_proof" CHECK (CASE WHEN "method" = 'STORE_CREDIT' THEN "voucherCode" IS NOT NULL ELSE length(trim(coalesce("reference", ''))) >= 4 END);
CREATE FUNCTION refund_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Refund is append-only (% blocked)', TG_OP; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER refund_append_only BEFORE UPDATE OR DELETE ON "Refund" FOR EACH ROW EXECUTE FUNCTION refund_append_only();

-- "catalog.edit" used to include prices, new products and markdowns; those are now "catalog.price".
-- Anyone the owner gave (or took away) the old permission by hand keeps exactly what they had.
UPDATE "User" SET "permAdd" = array_append("permAdd", 'catalog.price') WHERE 'catalog.edit' = ANY("permAdd") AND NOT 'catalog.price' = ANY("permAdd");
UPDATE "User" SET "permRemove" = array_append("permRemove", 'catalog.price') WHERE 'catalog.edit' = ANY("permRemove") AND NOT 'catalog.price' = ANY("permRemove");
