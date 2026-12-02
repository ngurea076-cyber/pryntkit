-- AlterTable
ALTER TABLE "designs" ADD COLUMN     "folderId" UUID;

-- CreateTable
CREATE TABLE "design_folders" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "design_folders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "design_folders_userId_name_key" ON "design_folders"("userId", "name");

-- CreateIndex
CREATE INDEX "designs_folderId_idx" ON "designs"("folderId");

-- AddForeignKey
ALTER TABLE "designs" ADD CONSTRAINT "designs_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "design_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_folders" ADD CONSTRAINT "design_folders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

