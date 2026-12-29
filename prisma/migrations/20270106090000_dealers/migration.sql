-- CreateEnum
CREATE TYPE "WholesaleStatus" AS ENUM ('PENDING_APPROVAL', 'CONFIRMED', 'DISPATCHED', 'CANCELLED');

-- AlterTable
ALTER TABLE "TaxInvoice" ADD COLUMN     "wholesaleId" TEXT,
ALTER COLUMN "orderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "DealerPriceList" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discountPercent" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DealerPriceList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DealerPrice" (
    "priceListId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "DealerPrice_pkey" PRIMARY KEY ("priceListId","productId")
);

-- CreateTable
CREATE TABLE "Dealer" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "businessName" TEXT NOT NULL,
    "pan" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "creditLimit" INTEGER NOT NULL DEFAULT 0,
    "paymentTermsDays" INTEGER NOT NULL DEFAULT 30,
    "priceListId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dealer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WholesaleOrder" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "clientRef" TEXT NOT NULL,
    "dealerId" TEXT NOT NULL,
    "status" "WholesaleStatus" NOT NULL,
    "total" INTEGER NOT NULL,
    "paid" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedExposure" INTEGER,
    "storeId" TEXT,
    "dispatchedById" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "WholesaleOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WholesaleItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "variantId" TEXT,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitCost" INTEGER,

    CONSTRAINT "WholesaleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DealerPayment" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "clientRef" TEXT NOT NULL,
    "dealerId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "unallocated" INTEGER NOT NULL,
    "method" "SupplierPayMethod" NOT NULL,
    "reference" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DealerPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DealerPaymentAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DealerPaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DealerPriceList_name_key" ON "DealerPriceList"("name");

-- CreateIndex
CREATE INDEX "DealerPrice_productId_idx" ON "DealerPrice"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "Dealer_number_key" ON "Dealer"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Dealer_pan_key" ON "Dealer"("pan");

-- CreateIndex
CREATE INDEX "Dealer_active_businessName_idx" ON "Dealer"("active", "businessName");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleOrder_number_key" ON "WholesaleOrder"("number");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleOrder_clientRef_key" ON "WholesaleOrder"("clientRef");

-- CreateIndex
CREATE INDEX "WholesaleOrder_dealerId_status_idx" ON "WholesaleOrder"("dealerId", "status");

-- CreateIndex
CREATE INDEX "WholesaleOrder_status_dueDate_idx" ON "WholesaleOrder"("status", "dueDate");

-- CreateIndex
CREATE INDEX "WholesaleOrder_dispatchedAt_idx" ON "WholesaleOrder"("dispatchedAt");

-- CreateIndex
CREATE INDEX "WholesaleItem_orderId_idx" ON "WholesaleItem"("orderId");

-- CreateIndex
CREATE INDEX "WholesaleItem_variantId_idx" ON "WholesaleItem"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "DealerPayment_number_key" ON "DealerPayment"("number");

-- CreateIndex
CREATE UNIQUE INDEX "DealerPayment_clientRef_key" ON "DealerPayment"("clientRef");

-- CreateIndex
CREATE INDEX "DealerPayment_dealerId_receivedAt_idx" ON "DealerPayment"("dealerId", "receivedAt");

-- CreateIndex
CREATE INDEX "DealerPaymentAllocation_orderId_idx" ON "DealerPaymentAllocation"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "DealerPaymentAllocation_paymentId_orderId_key" ON "DealerPaymentAllocation"("paymentId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "TaxInvoice_wholesaleId_key" ON "TaxInvoice"("wholesaleId");

-- AddForeignKey
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_wholesaleId_fkey" FOREIGN KEY ("wholesaleId") REFERENCES "WholesaleOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealerPrice" ADD CONSTRAINT "DealerPrice_priceListId_fkey" FOREIGN KEY ("priceListId") REFERENCES "DealerPriceList"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealerPrice" ADD CONSTRAINT "DealerPrice_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dealer" ADD CONSTRAINT "Dealer_priceListId_fkey" FOREIGN KEY ("priceListId") REFERENCES "DealerPriceList"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WholesaleOrder" ADD CONSTRAINT "WholesaleOrder_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WholesaleOrder" ADD CONSTRAINT "WholesaleOrder_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WholesaleItem" ADD CONSTRAINT "WholesaleItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "WholesaleOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WholesaleItem" ADD CONSTRAINT "WholesaleItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealerPayment" ADD CONSTRAINT "DealerPayment_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealerPaymentAllocation" ADD CONSTRAINT "DealerPaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "DealerPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealerPaymentAllocation" ADD CONSTRAINT "DealerPaymentAllocation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "WholesaleOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- An invoice belongs to exactly one sale: a retail order or a wholesale order.
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_one_sale" CHECK (("orderId" IS NULL) <> ("wholesaleId" IS NULL));

-- Money rules the database enforces, whatever the application does.
ALTER TABLE "DealerPriceList" ADD CONSTRAINT "DealerPriceList_discount_range" CHECK ("discountPercent" BETWEEN 0 AND 90);
ALTER TABLE "DealerPrice" ADD CONSTRAINT "DealerPrice_positive" CHECK ("price" > 0);
ALTER TABLE "Dealer" ADD CONSTRAINT "Dealer_pan_format" CHECK ("pan" ~ '^[0-9]{9}$');
ALTER TABLE "Dealer" ADD CONSTRAINT "Dealer_terms" CHECK ("creditLimit" >= 0 AND "paymentTermsDays" BETWEEN 0 AND 365);
ALTER TABLE "WholesaleOrder" ADD CONSTRAINT "WholesaleOrder_amounts" CHECK ("total" > 0 AND "paid" >= 0 AND "paid" <= "total");
-- a dispatched order has its date, due date and location; nothing else can be owed or paid
ALTER TABLE "WholesaleOrder" ADD CONSTRAINT "WholesaleOrder_dispatched" CHECK (
  ("status" = 'DISPATCHED' AND "dispatchedAt" IS NOT NULL AND "dueDate" IS NOT NULL AND "dueDate" >= "dispatchedAt")
  OR ("status" <> 'DISPATCHED' AND "dispatchedAt" IS NULL AND "paid" = 0));
ALTER TABLE "WholesaleItem" ADD CONSTRAINT "WholesaleItem_amounts" CHECK ("quantity" > 0 AND "unitPrice" > 0);
ALTER TABLE "DealerPayment" ADD CONSTRAINT "DealerPayment_amounts" CHECK ("amount" > 0 AND "unallocated" >= 0 AND "unallocated" <= "amount");
ALTER TABLE "DealerPaymentAllocation" ADD CONSTRAINT "DealerPaymentAllocation_positive" CHECK ("amount" > 0);

-- Money received from dealers in a closed month can't be added, voided or changed (as for supplier payments).
CREATE FUNCTION dealer_payment_month_lock() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."amount" = OLD."amount" AND NEW."receivedAt" = OLD."receivedAt" AND NEW."dealerId" = OLD."dealerId"
     AND (NEW."voidedAt" IS NOT DISTINCT FROM OLD."voidedAt") THEN RETURN NEW; END IF;
  IF TG_OP <> 'INSERT' AND month_is_closed(nepal_month(OLD."receivedAt")) THEN RAISE EXCEPTION 'Month % is closed: reopen it to change its books', nepal_month(OLD."receivedAt"); END IF;
  IF TG_OP <> 'DELETE' AND month_is_closed(nepal_month(NEW."receivedAt")) THEN RAISE EXCEPTION 'Month % is closed: reopen it to change its books', nepal_month(NEW."receivedAt"); END IF;
  RETURN COALESCE(NEW, OLD);
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER dealer_payment_month_lock BEFORE INSERT OR UPDATE OR DELETE ON "DealerPayment" FOR EACH ROW EXECUTE FUNCTION dealer_payment_month_lock();
