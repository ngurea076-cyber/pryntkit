-- CreateEnum
CREATE TYPE "BannerPlacement" AS ENUM ('ANNOUNCEMENT_BAR', 'HOME_PROMO', 'TEMPLATES_TOP');

-- CreateEnum
CREATE TYPE "CampaignType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "CampaignScope" AS ENUM ('ALL', 'TEMPLATES', 'CATEGORIES', 'BUNDLES');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "campaignId" UUID,
ADD COLUMN     "couponCode" TEXT;

-- AlterTable
ALTER TABLE "templates" ADD COLUMN     "draftDocument" JSONB,
ADD COLUMN     "draftFields" JSONB,
ADD COLUMN     "draftUpdatedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "site_banners" (
    "id" UUID NOT NULL,
    "placement" "BannerPlacement" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "ctaLabel" TEXT,
    "ctaHref" TEXT,
    "backgroundColor" TEXT NOT NULL DEFAULT '#171a20',
    "textColor" TEXT NOT NULL DEFAULT '#ffffff',
    "imageUrl" TEXT,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "site_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "code" TEXT,
    "type" "CampaignType" NOT NULL,
    "value" INTEGER NOT NULL,
    "scope" "CampaignScope" NOT NULL DEFAULT 'ALL',
    "templateIds" TEXT[],
    "categoryIds" TEXT[],
    "bundleIds" TEXT[],
    "minSubtotalCents" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "maxRedemptions" INTEGER,
    "perCustomerLimit" INTEGER NOT NULL DEFAULT 1,
    "budgetCents" INTEGER,
    "firstPurchaseOnly" BOOLEAN NOT NULL DEFAULT false,
    "showOnSite" BOOLEAN NOT NULL DEFAULT true,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_redemptions" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "discountCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "site_banners_placement_isActive_sortOrder_idx" ON "site_banners"("placement", "isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_code_key" ON "campaigns"("code");

-- CreateIndex
CREATE INDEX "campaigns_status_startsAt_idx" ON "campaigns"("status", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_redemptions_orderId_key" ON "campaign_redemptions"("orderId");

-- CreateIndex
CREATE INDEX "campaign_redemptions_campaignId_idx" ON "campaign_redemptions"("campaignId");

-- CreateIndex
CREATE INDEX "campaign_redemptions_userId_campaignId_idx" ON "campaign_redemptions"("userId", "campaignId");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_redemptions" ADD CONSTRAINT "campaign_redemptions_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_value_valid" CHECK (("type" = 'PERCENT' AND "value" BETWEEN 1 AND 90) OR ("type" = 'FIXED' AND "value" > 0));
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_limits_valid" CHECK ("minSubtotalCents" >= 0 AND "perCustomerLimit" >= 1 AND ("maxRedemptions" IS NULL OR "maxRedemptions" >= 1) AND ("budgetCents" IS NULL OR "budgetCents" > 0) AND ("endsAt" IS NULL OR "endsAt" > "startsAt"));
ALTER TABLE "campaign_redemptions" ADD CONSTRAINT "campaign_redemptions_discount_positive" CHECK ("discountCents" > 0);
ALTER TABLE "site_banners" ADD CONSTRAINT "site_banners_window_valid" CHECK ("endsAt" IS NULL OR "startsAt" IS NULL OR "endsAt" > "startsAt");
