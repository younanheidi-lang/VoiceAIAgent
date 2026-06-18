-- AlterTable
ALTER TABLE "Call" ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'twilio',
ADD COLUMN     "providerCallId" TEXT,
ADD COLUMN     "providerPayload" JSONB,
ADD COLUMN     "providerStatus" TEXT;

UPDATE "Call" SET "provider" = 'omnidimension' WHERE "omniCallId" IS NOT NULL;

-- CreateTable
CREATE TABLE "VoiceAgentPrompt" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "departmentId" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "tone" TEXT NOT NULL DEFAULT 'Professional',
    "greetingMessage" TEXT NOT NULL,
    "systemPrompt" TEXT NOT NULL,
    "fallbackMessage" TEXT NOT NULL,
    "transferInstruction" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceAgentPrompt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VoiceAgentPrompt_departmentId_idx" ON "VoiceAgentPrompt"("departmentId");

-- CreateIndex
CREATE INDEX "VoiceAgentPrompt_language_idx" ON "VoiceAgentPrompt"("language");

-- CreateIndex
CREATE INDEX "VoiceAgentPrompt_isActive_idx" ON "VoiceAgentPrompt"("isActive");

-- CreateIndex
CREATE INDEX "VoiceAgentPrompt_departmentId_language_isActive_idx" ON "VoiceAgentPrompt"("departmentId", "language", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Call_providerCallId_key" ON "Call"("providerCallId");

-- CreateIndex
CREATE INDEX "Call_provider_idx" ON "Call"("provider");

-- AddForeignKey
ALTER TABLE "VoiceAgentPrompt" ADD CONSTRAINT "VoiceAgentPrompt_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
