-- CreateEnum
CREATE TYPE "ApprovalKind" AS ENUM ('PURCHASE_ORDER', 'STOCK_COUNT', 'PAYROLL');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "PayrollRun" ADD COLUMN     "preparedById" TEXT;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "orderedById" TEXT;

-- CreateTable
CREATE TABLE "ApprovalRule" (
    "kind" "ApprovalKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "limit" BIGINT NOT NULL DEFAULT 0,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApprovalRule_pkey" PRIMARY KEY ("kind")
);

-- CreateTable
CREATE TABLE "ApprovalRequest" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "ApprovalKind" NOT NULL,
    "entityId" TEXT NOT NULL,
    "openKey" TEXT,
    "amount" BIGINT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "note" TEXT,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,

    CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_number_key" ON "ApprovalRequest"("number");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_openKey_key" ON "ApprovalRequest"("openKey");

-- CreateIndex
CREATE INDEX "ApprovalRequest_status_createdAt_idx" ON "ApprovalRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_kind_entityId_idx" ON "ApprovalRequest"("kind", "entityId");

-- CreateIndex
CREATE INDEX "Absence_leaveRequestId_idx" ON "Absence"("leaveRequestId");

-- CreateIndex
CREATE INDEX "BinAssignment_variantId_idx" ON "BinAssignment"("variantId");

-- CreateIndex
CREATE INDEX "BomLine_materialId_idx" ON "BomLine"("materialId");

-- CreateIndex
CREATE INDEX "CareCase_assigneeId_idx" ON "CareCase"("assigneeId");

-- CreateIndex
CREATE INDEX "CartItem_variantId_idx" ON "CartItem"("variantId");

-- CreateIndex
CREATE INDEX "CommissionRule_storeId_idx" ON "CommissionRule"("storeId");

-- CreateIndex
CREATE INDEX "CreditAllocation_billId_idx" ON "CreditAllocation"("billId");

-- CreateIndex
CREATE INDEX "DamageEntry_creditNoteId_idx" ON "DamageEntry"("creditNoteId");

-- CreateIndex
CREATE INDEX "DamageEntry_variantId_idx" ON "DamageEntry"("variantId");

-- CreateIndex
CREATE INDEX "Dealer_priceListId_idx" ON "Dealer"("priceListId");

-- CreateIndex
CREATE INDEX "ExchangeItem_exchangeId_idx" ON "ExchangeItem"("exchangeId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_storeId_idx" ON "GoodsReceipt"("storeId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_purchaseOrderId_idx" ON "GoodsReceipt"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "GoodsReceiptItem_receiptId_idx" ON "GoodsReceiptItem"("receiptId");

-- CreateIndex
CREATE INDEX "Issue_createdById_idx" ON "Issue"("createdById");

-- CreateIndex
CREATE INDEX "Material_supplierId_idx" ON "Material"("supplierId");

-- CreateIndex
CREATE INDEX "Order_codRemittanceId_idx" ON "Order"("codRemittanceId");

-- CreateIndex
CREATE INDEX "OrderAllocation_orderItemId_idx" ON "OrderAllocation"("orderItemId");

-- CreateIndex
CREATE INDEX "OrderAllocation_variantId_idx" ON "OrderAllocation"("variantId");

-- CreateIndex
CREATE INDEX "OrderItem_variantId_idx" ON "OrderItem"("variantId");

-- CreateIndex
CREATE INDEX "Payslip_userId_idx" ON "Payslip"("userId");

-- CreateIndex
CREATE INDEX "Product_categoryId_idx" ON "Product"("categoryId");

-- CreateIndex
CREATE INDEX "ProductionLine_variantId_idx" ON "ProductionLine"("variantId");

-- CreateIndex
CREATE INDEX "ProductionOrder_storeId_idx" ON "ProductionOrder"("storeId");

-- CreateIndex
CREATE INDEX "ProductionOrder_workshopId_idx" ON "ProductionOrder"("workshopId");

-- CreateIndex
CREATE INDEX "ProductionOrder_productId_idx" ON "ProductionOrder"("productId");

-- CreateIndex
CREATE INDEX "ProductionReceipt_orderId_idx" ON "ProductionReceipt"("orderId");

-- CreateIndex
CREATE INDEX "PurchaseOrderItem_variantId_idx" ON "PurchaseOrderItem"("variantId");

-- CreateIndex
CREATE INDEX "RecurringCost_storeId_idx" ON "RecurringCost"("storeId");

-- CreateIndex
CREATE INDEX "ReturnItem_returnId_idx" ON "ReturnItem"("returnId");

-- CreateIndex
CREATE INDEX "ReturnToOrigin_storeId_idx" ON "ReturnToOrigin"("storeId");

-- CreateIndex
CREATE INDEX "Review_userId_idx" ON "Review"("userId");

-- CreateIndex
CREATE INDEX "ShiftSwap_fromUserId_idx" ON "ShiftSwap"("fromUserId");

-- CreateIndex
CREATE INDEX "ShiftSwap_backShiftId_idx" ON "ShiftSwap"("backShiftId");

-- CreateIndex
CREATE INDEX "StockAlert_userId_idx" ON "StockAlert"("userId");

-- CreateIndex
CREATE INDEX "StockCountLine_variantId_idx" ON "StockCountLine"("variantId");

-- CreateIndex
CREATE INDEX "StockTransferItem_variantId_idx" ON "StockTransferItem"("variantId");

-- CreateIndex
CREATE INDEX "StoreVisit_templateId_idx" ON "StoreVisit"("templateId");

-- CreateIndex
CREATE INDEX "SupplierBill_storeId_idx" ON "SupplierBill"("storeId");

-- CreateIndex
CREATE INDEX "SupplierBill_purchaseOrderId_idx" ON "SupplierBill"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "WholesaleOrder_storeId_idx" ON "WholesaleOrder"("storeId");

-- CreateIndex
CREATE INDEX "WishlistItem_productId_idx" ON "WishlistItem"("productId");


-- ---------- approvals ----------
ALTER TABLE "ApprovalRule" ADD CONSTRAINT "ApprovalRule_limit" CHECK ("limit" >= 0);
-- waiting = open and undecided; decided = closed, with who and when
ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_state" CHECK (
  ("status" = 'PENDING' AND "openKey" IS NOT NULL AND "decidedAt" IS NULL)
  OR ("status" <> 'PENDING' AND "openKey" IS NULL AND "decidedAt" IS NOT NULL AND "decidedById" IS NOT NULL));
-- nobody approves their own request, whatever the application does (owners act directly and need no request)
ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_two_people" CHECK ("status" <> 'APPROVED' OR "decidedById" <> "requestedById");
-- decided once, then history
CREATE FUNCTION approval_request_final() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'ApprovalRequest is history and can''t be deleted'; END IF;
  IF OLD."status" <> 'PENDING' OR NEW."kind" <> OLD."kind" OR NEW."entityId" <> OLD."entityId" OR NEW."amount" <> OLD."amount"
     OR NEW."fingerprint" <> OLD."fingerprint" OR NEW."requestedById" <> OLD."requestedById" THEN
    RAISE EXCEPTION 'ApprovalRequest % is already decided or can''t be changed', OLD."number";
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER approval_request_final BEFORE UPDATE OR DELETE ON "ApprovalRequest" FOR EACH ROW EXECUTE FUNCTION approval_request_final();

-- ---------- orders are never deleted ----------
-- Deleting an order would take its lines, payments and history with it (ON DELETE CASCADE). Cancel it instead.
-- Only the demo seed, which wipes everything, says otherwise: SET LOCAL asson.wipe = 'on'.
CREATE FUNCTION order_no_delete() RETURNS trigger AS $$
BEGIN
  IF COALESCE(current_setting('asson.wipe', true), '') = 'on' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Orders can''t be deleted: cancel order % instead', OLD."number";
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER order_no_delete BEFORE DELETE ON "Order" FOR EACH ROW EXECUTE FUNCTION order_no_delete();
