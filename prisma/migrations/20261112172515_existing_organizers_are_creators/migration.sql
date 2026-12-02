-- Users who already organise events (campaigns, integrations or private poster templates) keep their event features.
UPDATE "users" SET "accountType" = 'creator'
WHERE "id" IN (SELECT "ownerId" FROM "event_campaigns")
   OR "id" IN (SELECT "ownerId" FROM "developer_integrations")
   OR "id" IN (SELECT "ownerId" FROM "templates" WHERE "ownerId" IS NOT NULL);
