-- CreateEnum
CREATE TYPE "EventCampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED');

-- CreateEnum
CREATE TYPE "IntegrationEnvironment" AS ENUM ('SANDBOX', 'LIVE');

-- CreateEnum
CREATE TYPE "RevokedPosterPolicy" AS ENUM ('KEEP_AVAILABLE', 'BLOCK_DOWNLOADS');

-- CreateEnum
CREATE TYPE "ParticipationStatus" AS ENUM ('DRAFT', 'RENDERING', 'FINALIZED', 'FAILED');

-- CreateEnum
CREATE TYPE "ParticipationSource" AS ENUM ('GUEST', 'LAUNCH', 'HEADLESS');

-- CreateEnum
CREATE TYPE "UsageEntryKind" AS ENUM ('CAPACITY_PURCHASE', 'CAPACITY_GRANT', 'SANDBOX_GRANT', 'FINALIZATION');

-- CreateEnum
CREATE TYPE "IntegrationStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "IntegrationType" AS ENUM ('TICKET_SYNC', 'VERIFICATION_API', 'HYBRID');

-- CreateEnum
CREATE TYPE "CampaignAccessMode" AS ENUM ('PUBLIC', 'TICKET_REQUIRED', 'CATEGORY_RESTRICTED', 'ALLOWLIST_RESTRICTED');

-- CreateEnum
CREATE TYPE "ExternalTicketStatus" AS ENUM ('VALID', 'CHECKED_IN', 'CANCELLED', 'REFUNDED', 'REVOKED', 'TRANSFERRED');

-- CreateEnum
CREATE TYPE "TicketSource" AS ENUM ('SYNC', 'VERIFICATION_API');

-- CreateEnum
CREATE TYPE "VerificationOutcome" AS ENUM ('ALLOWED', 'DENIED', 'ERROR');

-- CreateEnum
CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'EXHAUSTED');

-- AlterEnum
ALTER TYPE "OrderKind" ADD VALUE 'CAMPAIGN_CAPACITY';

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "capacityUnits" INTEGER,
ADD COLUMN     "eventCampaignId" UUID;

-- CreateTable
CREATE TABLE "event_campaign_groups" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "onePosterPerTicket" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_campaign_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_campaigns" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "templateVersionId" UUID NOT NULL,
    "groupId" UUID,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "status" "EventCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "environment" "IntegrationEnvironment" NOT NULL DEFAULT 'LIVE',
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "lowCapacityThreshold" INTEGER NOT NULL DEFAULT 10,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "fieldPolicies" JSONB NOT NULL DEFAULT '{}',
    "revisionLimit" INTEGER NOT NULL DEFAULT 2,
    "revokedPosterPolicy" "RevokedPosterPolicy" NOT NULL DEFAULT 'KEEP_AVAILABLE',
    "expiredNotifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "event_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_participations" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "source" "ParticipationSource" NOT NULL,
    "status" "ParticipationStatus" NOT NULL DEFAULT 'DRAFT',
    "values" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "accessTokenHash" TEXT,
    "userId" UUID,
    "renderCount" INTEGER NOT NULL DEFAULT 0,
    "outputKey" TEXT,
    "renderError" TEXT,
    "renderStartedAt" TIMESTAMPTZ(3),
    "finalizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaign_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_usage_entries" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "kind" "UsageEntryKind" NOT NULL,
    "units" INTEGER NOT NULL,
    "participationId" UUID,
    "orderItemId" UUID,
    "actorId" UUID,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_usage_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participation_uploads" (
    "id" UUID NOT NULL,
    "participationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "thumbKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "participation_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "developer_integrations" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'ACTIVE',
    "environment" "IntegrationEnvironment" NOT NULL DEFAULT 'LIVE',
    "integrationType" "IntegrationType" NOT NULL DEFAULT 'TICKET_SYNC',
    "verificationConfiguration" JSONB NOT NULL DEFAULT '{}',
    "allowedAttributeKeys" TEXT[],
    "freshnessSeconds" INTEGER NOT NULL DEFAULT 900,
    "rateLimitPerMinute" INTEGER NOT NULL DEFAULT 120,
    "webhookUrl" TEXT,
    "webhookSecretEnc" TEXT,
    "webhookEvents" TEXT[],
    "suspendedReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "developer_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_credentials" (
    "id" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "expiresAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "lastUsedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_tickets" (
    "id" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "externalTicketId" TEXT NOT NULL,
    "categoryId" TEXT,
    "categoryName" TEXT,
    "status" "ExternalTicketStatus" NOT NULL,
    "verifiedAttributes" JSONB NOT NULL DEFAULT '{}',
    "validFrom" TIMESTAMPTZ(3),
    "validUntil" TIMESTAMPTZ(3),
    "source" "TicketSource" NOT NULL,
    "sourceVersion" INTEGER NOT NULL DEFAULT 0,
    "sourceUpdatedAt" TIMESTAMPTZ(3),
    "lastVerifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "external_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_eligibility_rules" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "accessMode" "CampaignAccessMode" NOT NULL DEFAULT 'PUBLIC',
    "allowedIntegrationIds" TEXT[],
    "allowedEventIds" TEXT[],
    "allowedCategoryIds" TEXT[],
    "allowedCategoryNames" TEXT[],
    "permittedStatuses" "ExternalTicketStatus"[] DEFAULT ARRAY['VALID', 'CHECKED_IN']::"ExternalTicketStatus"[],
    "allowedTicketKeys" TEXT[],
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaign_eligibility_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_ticket_participations" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "externalTicketId" TEXT NOT NULL,
    "ticketId" UUID NOT NULL,
    "participationId" UUID NOT NULL,
    "eligibilityVerifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_ticket_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_group_entitlements" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "participationId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_group_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_verification_logs" (
    "id" UUID NOT NULL,
    "integrationId" UUID,
    "campaignId" UUID,
    "action" TEXT NOT NULL,
    "externalEventId" TEXT,
    "externalTicketId" TEXT,
    "outcome" "VerificationOutcome" NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_verification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poster_launch_sessions" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "participationId" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "returnUrl" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "poster_launch_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_webhook_deliveries" (
    "id" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "eventType" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "deliveryStatus" "WebhookDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3),
    "lastAttemptAt" TIMESTAMPTZ(3),
    "lastStatusCode" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" INTEGER,
    "response" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_request_logs" (
    "id" UUID NOT NULL,
    "integrationId" UUID,
    "credentialId" UUID,
    "method" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_request_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_campaign_groups_ownerId_idx" ON "event_campaign_groups"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "event_campaigns_slug_key" ON "event_campaigns"("slug");

-- CreateIndex
CREATE INDEX "event_campaigns_ownerId_createdAt_idx" ON "event_campaigns"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "event_campaigns_status_endsAt_idx" ON "event_campaigns"("status", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_participations_accessTokenHash_key" ON "campaign_participations"("accessTokenHash");

-- CreateIndex
CREATE INDEX "campaign_participations_campaignId_status_idx" ON "campaign_participations"("campaignId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_usage_entries_orderItemId_key" ON "campaign_usage_entries"("orderItemId");

-- CreateIndex
CREATE INDEX "campaign_usage_entries_campaignId_createdAt_idx" ON "campaign_usage_entries"("campaignId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_usage_entries_participationId_kind_key" ON "campaign_usage_entries"("participationId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "participation_uploads_key_key" ON "participation_uploads"("key");

-- CreateIndex
CREATE UNIQUE INDEX "participation_uploads_thumbKey_key" ON "participation_uploads"("thumbKey");

-- CreateIndex
CREATE INDEX "participation_uploads_participationId_idx" ON "participation_uploads"("participationId");

-- CreateIndex
CREATE INDEX "developer_integrations_ownerId_idx" ON "developer_integrations"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "integration_credentials_keyPrefix_key" ON "integration_credentials"("keyPrefix");

-- CreateIndex
CREATE INDEX "integration_credentials_integrationId_idx" ON "integration_credentials"("integrationId");

-- CreateIndex
CREATE INDEX "external_tickets_integrationId_updatedAt_idx" ON "external_tickets"("integrationId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "external_tickets_integrationId_externalEventId_externalTick_key" ON "external_tickets"("integrationId", "externalEventId", "externalTicketId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_eligibility_rules_campaignId_key" ON "campaign_eligibility_rules"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_ticket_participations_participationId_key" ON "campaign_ticket_participations"("participationId");

-- CreateIndex
CREATE INDEX "campaign_ticket_participations_ticketId_idx" ON "campaign_ticket_participations"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_ticket_participations_integrationId_externalEventI_key" ON "campaign_ticket_participations"("integrationId", "externalEventId", "externalTicketId", "campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_group_entitlements_participationId_key" ON "ticket_group_entitlements"("participationId");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_group_entitlements_groupId_ticketId_key" ON "ticket_group_entitlements"("groupId", "ticketId");

-- CreateIndex
CREATE INDEX "ticket_verification_logs_integrationId_createdAt_idx" ON "ticket_verification_logs"("integrationId", "createdAt");

-- CreateIndex
CREATE INDEX "ticket_verification_logs_campaignId_createdAt_idx" ON "ticket_verification_logs"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "ticket_verification_logs_outcome_createdAt_idx" ON "ticket_verification_logs"("outcome", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "poster_launch_sessions_tokenHash_key" ON "poster_launch_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "poster_launch_sessions_participationId_idx" ON "poster_launch_sessions"("participationId");

-- CreateIndex
CREATE INDEX "integration_webhook_deliveries_deliveryStatus_nextAttemptAt_idx" ON "integration_webhook_deliveries"("deliveryStatus", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "integration_webhook_deliveries_integrationId_createdAt_idx" ON "integration_webhook_deliveries"("integrationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "integration_webhook_deliveries_integrationId_dedupeKey_key" ON "integration_webhook_deliveries"("integrationId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_integrationId_key_key" ON "idempotency_records"("integrationId", "key");

-- CreateIndex
CREATE INDEX "api_request_logs_integrationId_createdAt_idx" ON "api_request_logs"("integrationId", "createdAt");

-- CreateIndex
CREATE INDEX "api_request_logs_createdAt_idx" ON "api_request_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_eventCampaignId_fkey" FOREIGN KEY ("eventCampaignId") REFERENCES "event_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_campaign_groups" ADD CONSTRAINT "event_campaign_groups_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_campaigns" ADD CONSTRAINT "event_campaigns_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_campaigns" ADD CONSTRAINT "event_campaigns_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_campaigns" ADD CONSTRAINT "event_campaigns_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_campaigns" ADD CONSTRAINT "event_campaigns_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "event_campaign_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_participations" ADD CONSTRAINT "campaign_participations_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "event_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_usage_entries" ADD CONSTRAINT "campaign_usage_entries_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "event_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_usage_entries" ADD CONSTRAINT "campaign_usage_entries_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "campaign_participations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participation_uploads" ADD CONSTRAINT "participation_uploads_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "campaign_participations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "developer_integrations" ADD CONSTRAINT "developer_integrations_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_credentials" ADD CONSTRAINT "integration_credentials_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_tickets" ADD CONSTRAINT "external_tickets_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_eligibility_rules" ADD CONSTRAINT "campaign_eligibility_rules_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "event_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_ticket_participations" ADD CONSTRAINT "campaign_ticket_participations_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "event_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_ticket_participations" ADD CONSTRAINT "campaign_ticket_participations_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_ticket_participations" ADD CONSTRAINT "campaign_ticket_participations_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "external_tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_ticket_participations" ADD CONSTRAINT "campaign_ticket_participations_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "campaign_participations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_group_entitlements" ADD CONSTRAINT "ticket_group_entitlements_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "event_campaign_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_group_entitlements" ADD CONSTRAINT "ticket_group_entitlements_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "external_tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_verification_logs" ADD CONSTRAINT "ticket_verification_logs_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poster_launch_sessions" ADD CONSTRAINT "poster_launch_sessions_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "event_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poster_launch_sessions" ADD CONSTRAINT "poster_launch_sessions_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "campaign_participations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_webhook_deliveries" ADD CONSTRAINT "integration_webhook_deliveries_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_request_logs" ADD CONSTRAINT "api_request_logs_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "developer_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
