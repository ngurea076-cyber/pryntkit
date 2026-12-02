-- Order items may now be a campaign usage package (no template/bundle, no access window).
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_amounts_valid";
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_amounts_valid" CHECK (
  "unitPriceCents" >= 0 AND "quantity" >= 1 AND "totalCents" = "unitPriceCents" * "quantity"
  AND ("accessDays" >= 1 OR ("eventCampaignId" IS NOT NULL AND "accessDays" = 0))
);
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_one_product";
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_one_product" CHECK (
  (("templateId" IS NOT NULL)::int + ("bundleId" IS NOT NULL)::int + ("eventCampaignId" IS NOT NULL)::int) = 1
);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_capacity_units" CHECK (
  ("eventCampaignId" IS NULL AND "capacityUnits" IS NULL) OR ("eventCampaignId" IS NOT NULL AND "capacityUnits" > 0)
);

-- Capacity invariants: a campaign can never use more than it has (last line of defence behind
-- the conditional update in ParticipationService.finalize).
ALTER TABLE "event_campaigns" ADD CONSTRAINT "event_campaigns_capacity_valid" CHECK (
  "capacity" >= 0 AND "usedCount" >= 0 AND "usedCount" <= "capacity" AND "lowCapacityThreshold" >= 0 AND "revisionLimit" >= 0
);
ALTER TABLE "event_campaigns" ADD CONSTRAINT "event_campaigns_window_valid" CHECK ("endsAt" IS NULL OR "startsAt" IS NULL OR "endsAt" > "startsAt");
ALTER TABLE "campaign_usage_entries" ADD CONSTRAINT "campaign_usage_entries_units_valid" CHECK (
  ("kind" = 'FINALIZATION' AND "units" = -1 AND "participationId" IS NOT NULL) OR ("kind" <> 'FINALIZATION' AND "units" > 0)
);
ALTER TABLE "campaign_participations" ADD CONSTRAINT "campaign_participations_counts_valid" CHECK ("renderCount" >= 0 AND "revision" >= 1);
ALTER TABLE "integration_webhook_deliveries" ADD CONSTRAINT "integration_webhook_deliveries_attempts_valid" CHECK ("attemptCount" >= 0);
ALTER TABLE "developer_integrations" ADD CONSTRAINT "developer_integrations_limits_valid" CHECK ("rateLimitPerMinute" >= 1 AND "freshnessSeconds" >= 0);
