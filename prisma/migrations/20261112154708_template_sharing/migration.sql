-- CreateEnum
CREATE TYPE "TemplateSharePermission" AS ENUM ('VIEW', 'USE');

-- AlterTable
ALTER TABLE "templates" ADD COLUMN     "isPrivate" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "template_shares" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "permission" "TemplateSharePermission" NOT NULL DEFAULT 'USE',
    "invitedById" UUID,
    "expiresAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "template_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "template_shares_email_idx" ON "template_shares"("email");

-- CreateIndex
CREATE UNIQUE INDEX "template_shares_templateId_email_key" ON "template_shares"("templateId", "email");

-- AddForeignKey
ALTER TABLE "template_shares" ADD CONSTRAINT "template_shares_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_shares" ADD CONSTRAINT "template_shares_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
