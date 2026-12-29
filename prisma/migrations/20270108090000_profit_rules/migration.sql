-- The profit rules (docs/Architecture.md, "Profit rules"). Additive: new columns, filled in for old rows. Nothing
-- existing is changed or removed.

ALTER TABLE "Order" ADD COLUMN "soldAt" TIMESTAMP(3), ADD COLUMN "returnedAt" TIMESTAMP(3);
ALTER TABLE "InventoryLog" ADD COLUMN "lost" INTEGER, ADD COLUMN "unitCost" INTEGER;
ALTER TABLE "ReturnToOrigin" ADD COLUMN "claimReceived" INTEGER, ADD COLUMN "claimReceivedAt" TIMESTAMP(3), ADD COLUMN "claimReference" TEXT, ADD COLUMN "claimReceivedById" TEXT;
ALTER TABLE "SupplierBill" ADD COLUMN "expenseCategory" "ExpenseCategory", ADD COLUMN "storeId" TEXT;
ALTER TABLE "CodRemittance" ADD COLUMN "alreadyCounted" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- a bill is for goods (perhaps on a purchase order) or for a service, never both: its cost would count twice
ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_goods_or_service" CHECK ("expenseCategory" IS NULL OR "purchaseOrderId" IS NULL);
ALTER TABLE "CodRemittance" ADD CONSTRAINT "CodRemittance_alreadyCounted_range" CHECK ("alreadyCounted" >= 0 AND "alreadyCounted" <= GREATEST("expected" - "received", 0));
ALTER TABLE "ReturnToOrigin" ADD CONSTRAINT "ReturnToOrigin_claim_received" CHECK (("claimReceived" IS NULL) = ("claimReceivedAt" IS NULL) AND ("claimReceived" IS NULL OR "claimReceived" >= 0));

-- ---------- when a sale counts ----------
-- One place for every code path: the day the goods reached the customer, and the day a whole return came in. Set
-- once, then fixed. A till sale that arrives late from an offline till, when its month is already closed, counts
-- now: a closed month never changes.
CREATE FUNCTION order_sale_dates() RETURNS trigger AS $$
DECLARE t timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW."soldAt" := COALESCE(OLD."soldAt", NEW."soldAt");
    NEW."returnedAt" := COALESCE(OLD."returnedAt", NEW."returnedAt");
  END IF;
  IF NEW."soldAt" IS NULL AND NEW."status" IN ('DELIVERED', 'RETURN_REQUESTED', 'RETURNED') THEN
    NEW."soldAt" := CASE WHEN TG_OP = 'INSERT' THEN NEW."createdAt" ELSE t END;
    IF month_is_closed(nepal_month(NEW."soldAt")) THEN NEW."soldAt" := t; END IF;
  END IF;
  IF NEW."returnedAt" IS NULL AND NEW."status" = 'RETURNED' THEN
    NEW."returnedAt" := CASE WHEN TG_OP = 'INSERT' THEN NEW."updatedAt" ELSE t END;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

-- old orders: from their timeline, then the invoice, then what the order itself says
UPDATE "Order" o SET "soldAt" = CASE WHEN o."channel" = 'STORE' THEN o."createdAt" ELSE COALESCE(e."at", i."issuedAt", o."createdAt") END
FROM "Order" x
  LEFT JOIN (SELECT "orderId", MIN("createdAt") AS "at" FROM "OrderEvent" WHERE "status" = 'DELIVERED' GROUP BY 1) e ON e."orderId" = x."id"
  LEFT JOIN "TaxInvoice" i ON i."orderId" = x."id"
WHERE x."id" = o."id" AND o."status" IN ('DELIVERED', 'RETURN_REQUESTED', 'RETURNED');
UPDATE "Order" o SET "returnedAt" = COALESCE(e."at", o."updatedAt")
FROM "Order" x LEFT JOIN (SELECT "orderId", MAX("createdAt") AS "at" FROM "OrderEvent" WHERE "status" = 'RETURNED' GROUP BY 1) e ON e."orderId" = x."id"
WHERE x."id" = o."id" AND o."status" = 'RETURNED';

CREATE TRIGGER order_sale_dates BEFORE INSERT OR UPDATE OF "status", "soldAt", "returnedAt" ON "Order" FOR EACH ROW EXECUTE FUNCTION order_sale_dates();

-- ---------- lost stock ----------
-- Old ledger rows that were losses, at today's cost (what each unit cost then wasn't kept).
UPDATE "InventoryLog" l SET "lost" = -l."delta", "unitCost" = v."costPrice"
FROM "Variant" v WHERE v."id" = l."variantId" AND l."delta" <> 0
  AND (l."reason" IN ('COUNT', 'MANUAL_ADJUST', 'DAMAGED') OR (l."reason" = 'RETURN_RESTOCK' AND l."note" LIKE 'Repaired: %'));
UPDATE "InventoryLog" l SET "lost" = (substring(l."note" from ': (\d+) of \d+ missing'))::int, "unitCost" = v."costPrice"
FROM "Variant" v WHERE v."id" = l."variantId" AND l."reason" = 'TRANSFER_LOSS' AND l."note" ~ ': \d+ of \d+ missing';
UPDATE "InventoryLog" l SET "lost" = (substring(l."note" from 'came back damaged from the courier \((\d+) unit'))::int, "unitCost" = v."costPrice"
FROM "Variant" v WHERE v."id" = l."variantId" AND l."reason" = 'DAMAGED' AND l."note" ~ 'came back damaged from the courier \(\d+ unit';
-- parcels couriers lost had no ledger row: one per size and location the units came from
INSERT INTO "InventoryLog" ("id", "variantId", "storeId", "delta", "reason", "note", "orderId", "actorId", "lost", "unitCost", "createdAt")
SELECT 'lost_' || a."id", a."variantId", a."storeId", 0, 'COURIER_LOST', 'Lost by ' || r."carrier", r."orderId", r."closedById", a."quantity", COALESCE(oi."unitCost", v."costPrice"), COALESCE(r."closedAt", r."startedAt")
FROM "ReturnToOrigin" r JOIN "OrderAllocation" a ON a."orderId" = r."orderId" JOIN "OrderItem" oi ON oi."id" = a."orderItemId" JOIN "Variant" v ON v."id" = a."variantId"
WHERE r."state" = 'LOST' AND a."quantity" > 0;

-- ---------- closed months ----------
-- what a bill is for decides whether it's a cost of its month, so that is locked too
CREATE OR REPLACE FUNCTION bill_month_lock() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."amount" = OLD."amount" AND NEW."vatAmount" = OLD."vatAmount" AND NEW."billDate" = OLD."billDate"
     AND NEW."supplierId" = OLD."supplierId" AND NEW."expenseCategory" IS NOT DISTINCT FROM OLD."expenseCategory"
     AND NEW."storeId" IS NOT DISTINCT FROM OLD."storeId" AND NOT (NEW."status" = 'VOID' AND OLD."status" <> 'VOID') THEN RETURN NEW; END IF;
  IF TG_OP <> 'INSERT' AND month_is_closed(nepal_month(OLD."billDate")) THEN RAISE EXCEPTION 'Month % is closed: reopen it to change its books', nepal_month(OLD."billDate"); END IF;
  IF TG_OP <> 'DELETE' AND month_is_closed(nepal_month(NEW."billDate")) THEN RAISE EXCEPTION 'Month % is closed: reopen it to change its books', nepal_month(NEW."billDate"); END IF;
  RETURN COALESCE(NEW, OLD);
END; $$ LANGUAGE plpgsql;

-- ---------- indexes ----------
CREATE INDEX "Order_soldAt_idx" ON "Order"("soldAt");
CREATE INDEX "Order_returnedAt_idx" ON "Order"("returnedAt");
CREATE INDEX "ReturnToOrigin_closedAt_idx" ON "ReturnToOrigin"("closedAt");
CREATE INDEX "ReturnToOrigin_claimReceivedAt_idx" ON "ReturnToOrigin"("claimReceivedAt");
CREATE INDEX "SupplierBill_billDate_idx" ON "SupplierBill"("billDate");
-- only the few ledger rows that are losses (not in schema.prisma: Prisma can't describe partial indexes)
CREATE INDEX "InventoryLog_lost_idx" ON "InventoryLog"("createdAt") WHERE "lost" IS NOT NULL;
