-- CreateEnum
CREATE TYPE "VacancyStatus" AS ENUM ('REQUESTED', 'OPEN', 'DECLINED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ApplicationStage" AS ENUM ('APPLIED', 'SHORTLISTED', 'INTERVIEW', 'TRIAL', 'REFERENCES', 'OFFER', 'HIRED', 'REJECTED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "Vacancy" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "storeId" TEXT,
    "openings" INTEGER NOT NULL DEFAULT 1,
    "hours" TEXT NOT NULL DEFAULT 'FULL_TIME',
    "payMin" INTEGER NOT NULL,
    "payMax" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "mustHaves" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "closesOn" TEXT NOT NULL,
    "status" "VacancyStatus" NOT NULL DEFAULT 'REQUESTED',
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vacancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "vacancyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "district" TEXT,
    "experience" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "knowsStaff" TEXT,
    "source" TEXT NOT NULL DEFAULT 'WEBSITE',
    "stage" "ApplicationStage" NOT NULL DEFAULT 'APPLIED',
    "stageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "interviewAt" TIMESTAMP(3),
    "interviewPlace" TEXT,
    "trialNotes" TEXT,
    "referenceNotes" TEXT,
    "idChecked" BOOLEAN NOT NULL DEFAULT false,
    "offerPay" INTEGER,
    "offerStartOn" TEXT,
    "offerById" TEXT,
    "offerOkById" TEXT,
    "offerOkAt" TIMESTAMP(3),
    "closeReason" TEXT,
    "hiredUserId" TEXT,
    "erasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewScore" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "byId" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "honesty" INTEGER NOT NULL,
    "customer" INTEGER NOT NULL,
    "accuracy" INTEGER NOT NULL,
    "skills" INTEGER NOT NULL,
    "attitude" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterviewScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationEvent" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "stage" "ApplicationStage",
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vacancy_number_key" ON "Vacancy"("number");

-- CreateIndex
CREATE INDEX "Vacancy_status_closesOn_idx" ON "Vacancy"("status", "closesOn");

-- CreateIndex
CREATE INDEX "Vacancy_storeId_status_idx" ON "Vacancy"("storeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Application_number_key" ON "Application"("number");

-- CreateIndex
CREATE INDEX "Application_vacancyId_stage_createdAt_idx" ON "Application"("vacancyId", "stage", "createdAt");

-- CreateIndex
CREATE INDEX "Application_stage_stageAt_idx" ON "Application"("stage", "stageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_vacancyId_phone_key" ON "Application"("vacancyId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewScore_applicationId_byId_key" ON "InterviewScore"("applicationId", "byId");

-- CreateIndex
CREATE INDEX "ApplicationEvent_applicationId_createdAt_idx" ON "ApplicationEvent"("applicationId", "createdAt");

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_vacancyId_fkey" FOREIGN KEY ("vacancyId") REFERENCES "Vacancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewScore" ADD CONSTRAINT "InterviewScore_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationEvent" ADD CONSTRAINT "ApplicationEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

