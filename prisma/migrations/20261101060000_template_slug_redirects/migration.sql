-- CreateTable
CREATE TABLE "template_slug_redirects" (
    "slug" TEXT NOT NULL,
    "templateId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_slug_redirects_pkey" PRIMARY KEY ("slug")
);

-- CreateIndex
CREATE INDEX "template_slug_redirects_templateId_idx" ON "template_slug_redirects"("templateId");

-- AddForeignKey
ALTER TABLE "template_slug_redirects" ADD CONSTRAINT "template_slug_redirects_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

