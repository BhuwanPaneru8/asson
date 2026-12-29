-- CreateTable
CREATE TABLE "BuyingSeason" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuyingSeason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuyingBudget" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuyingBudget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BuyingSeason_name_key" ON "BuyingSeason"("name");

-- CreateIndex
CREATE INDEX "BuyingSeason_startsOn_idx" ON "BuyingSeason"("startsOn");

-- CreateIndex
CREATE INDEX "BuyingBudget_categoryId_idx" ON "BuyingBudget"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "BuyingBudget_seasonId_categoryId_key" ON "BuyingBudget"("seasonId", "categoryId");

-- AddForeignKey
ALTER TABLE "BuyingBudget" ADD CONSTRAINT "BuyingBudget_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "BuyingSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyingBudget" ADD CONSTRAINT "BuyingBudget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A season runs forwards, and a budget is never negative
ALTER TABLE "BuyingSeason" ADD CONSTRAINT "BuyingSeason_dates_check" CHECK ("startsOn" <= "endsOn");
ALTER TABLE "BuyingBudget" ADD CONSTRAINT "BuyingBudget_amount_check" CHECK ("amount" >= 0);
