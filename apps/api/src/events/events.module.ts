import { Module } from "@nestjs/common";
import { TemplateAssetsModule } from "../admin/assets/template-assets.controller.js";
import { BuilderModule } from "../admin/builder/builder.controller.js";
import { ENV, type Env } from "../config/env.js";
import { PaymentsModule } from "../payments/payments.controller.js";
import { ApiKeyGuard, IdempotencyService } from "./api-key.guard.js";
import { SecretBox } from "./crypto.js";
import { DeveloperApiController } from "./developer-api.controller.js";
import { EventCampaignsService } from "./event-campaigns.service.js";
import { AdminIntegrationsController, EventsPublicController, OrganizerController } from "./events.controller.js";
import { IntegrationsService } from "./integrations.service.js";
import { OrganizerTemplatesController, OrganizerTemplatesService } from "./organizer-templates.js";
import { ParticipationService } from "./participation.service.js";
import { TicketsService } from "./tickets.service.js";
import { WebhooksService } from "./webhooks.service.js";

/** Event poster campaigns, ticket-based eligibility and the developer API (master prompt v4.1). */
@Module({
  imports: [PaymentsModule, TemplateAssetsModule, BuilderModule],
  controllers: [DeveloperApiController, EventsPublicController, OrganizerController, OrganizerTemplatesController, AdminIntegrationsController],
  providers: [
    { provide: SecretBox, useFactory: (env: Env) => new SecretBox(env.INTEGRATION_SECRET ?? env.BETTER_AUTH_SECRET), inject: [ENV] },
    TicketsService,
    ParticipationService,
    WebhooksService,
    EventCampaignsService,
    IntegrationsService,
    IdempotencyService,
    OrganizerTemplatesService,
    ApiKeyGuard,
  ],
})
export class EventsModule {}
