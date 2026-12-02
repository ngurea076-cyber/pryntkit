import { Module } from "@nestjs/common";
import { AdminCommerceModule } from "./admin/commerce/admin-commerce.controller.js";
import { TemplateAssetsModule } from "./admin/assets/template-assets.controller.js";
import { BuilderModule } from "./admin/builder/builder.controller.js";
import { ReportsModule } from "./admin/reports/reports.controller.js";
import { AdminUsersModule } from "./admin/users/admin-users.controller.js";
import { AuditModule } from "./audit/audit.service.js";
import { AuthModule } from "./auth/auth.module.js";
import { CatalogModule } from "./catalog/catalog.controller.js";
import { ContactModule } from "./contact/contact.controller.js";
import { DesignsModule } from "./designs/designs.controller.js";
import { BannersModule } from "./marketing/banners.controller.js";
import { CampaignsModule } from "./marketing/campaigns.controller.js";
import { PaymentsModule } from "./payments/payments.controller.js";
import { UploadsModule } from "./uploads/uploads.controller.js";
import { EventsModule } from "./events/events.module.js";
import { EngagementModule } from "./engagement/engagement.controller.js";
import { ConfigModule } from "./config/config.module.js";
import { HealthModule } from "./health/health.controller.js";
import { MeModule } from "./me/me.controller.js";
import { AiModule } from "./ai/ai.controller.js";
import { ContentModule } from "./content/content.controller.js";
import { TemplateSharesModule } from "./sharing/template-shares.controller.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { QueueModule } from "./queue/queue.module.js";
import { StorageModule } from "./storage/storage.service.js";

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    AuditModule,
    StorageModule,
    QueueModule,
    HealthModule,
    MeModule,
    AiModule,
    ContentModule,
    TemplateSharesModule,
    AdminUsersModule,
    AdminCommerceModule,
    ReportsModule,
    BuilderModule,
    TemplateAssetsModule,
    CatalogModule,
    EngagementModule,
    ContactModule,
    DesignsModule,
    PaymentsModule,
    CampaignsModule,
    BannersModule,
    UploadsModule,
    EventsModule,
  ],
})
export class AppModule {}
