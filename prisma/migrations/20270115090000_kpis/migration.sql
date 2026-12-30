-- Company KPIs: the owner's own targets, and a daily photo of figures that can't be worked out for the past.
CREATE TABLE "KpiTarget" (
    "key" TEXT NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedByName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiTarget_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "KpiSnapshot" (
    "day" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "num" BIGINT NOT NULL,
    "den" BIGINT NOT NULL,

    CONSTRAINT "KpiSnapshot_pkey" PRIMARY KEY ("day","key")
);
