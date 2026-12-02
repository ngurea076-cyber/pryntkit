-- CreateTable
CREATE TABLE "template_assets" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "thumbKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "uploadedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "template_assets_key_key" ON "template_assets"("key");

-- CreateIndex
CREATE UNIQUE INDEX "template_assets_thumbKey_key" ON "template_assets"("thumbKey");

-- CreateIndex
CREATE INDEX "template_assets_createdAt_idx" ON "template_assets"("createdAt");

-- AddForeignKey
ALTER TABLE "template_assets" ADD CONSTRAINT "template_assets_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "template_assets" ADD CONSTRAINT "template_assets_dimensions_valid" CHECK ("width" > 0 AND "height" > 0 AND "bytes" > 0);
