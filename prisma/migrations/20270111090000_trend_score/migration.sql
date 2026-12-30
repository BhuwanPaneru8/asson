-- How wanted a product is right now (recent orders, bag adds and views), rebuilt nightly by recommend.build.
-- Adds a column with a default and an index; changes no existing data.
ALTER TABLE "Product" ADD COLUMN "trendScore" DOUBLE PRECISION NOT NULL DEFAULT 0;
CREATE INDEX "Product_status_trendScore_idx" ON "Product"("status", "trendScore");
