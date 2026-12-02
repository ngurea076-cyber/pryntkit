import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import { z } from "zod";
import { CurrentUser, Public, RequirePermissions, SkipOriginCheck } from "../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../auth/auth.types.js";
import { slugParam } from "../catalog/catalog.schemas.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { CampaignsModule } from "../marketing/campaigns.controller.js";
import { bundleBody, bundlePatch, BundlesService } from "./bundles.service.js";
import { EntitlementsService } from "./entitlements.service.js";
import { PaymentsService } from "./payments.service.js";
import { PaystackClient } from "./paystack.client.js";

const uuid = new ParseUUIDPipe();
const referenceBody = z.object({ reference: z.string().regex(/^[A-Za-z0-9_.=-]{6,100}$/) });
const checkoutBody = z.object({ code: z.string().trim().max(30).optional() }).default({});

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly entitlements: EntitlementsService,
    private readonly bundles: BundlesService,
    private readonly paystack: PaystackClient,
  ) {}

  @Public()
  @Get("payments/config")
  config() {
    return { enabled: this.paystack.configured, currency: "KES" };
  }

  @Post("checkout/templates/:templateId")
  checkoutTemplate(
    @CurrentUser() user: RequestUser,
    @Param("templateId", uuid) templateId: string,
    @Body(new ZodPipe(checkoutBody)) body: z.infer<typeof checkoutBody>,
  ) {
    return this.payments.checkoutTemplate({ id: user.id, email: user.email }, templateId, body.code);
  }

  @Post("bundles/:id/checkout")
  checkoutBundle(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Body(new ZodPipe(checkoutBody)) body: z.infer<typeof checkoutBody>,
  ) {
    return this.payments.checkoutBundle({ id: user.id, email: user.email }, id, body.code);
  }

  /** Paystack → us. Authenticated by HMAC signature, not cookies. */
  @Public()
  @SkipOriginCheck()
  @Post("payments/paystack/webhook")
  @HttpCode(200)
  webhook(@Req() req: RawBodyRequest<AuthenticatedRequest>, @Headers("x-paystack-signature") signature?: string) {
    return this.payments.handleWebhook(req.rawBody, signature);
  }

  @Post("payments/verify")
  @HttpCode(200)
  verify(@CurrentUser() user: RequestUser, @Body(new ZodPipe(referenceBody)) body: z.infer<typeof referenceBody>) {
    return this.payments.verifyForUser(user.id, body.reference);
  }

  @Get("me/orders")
  orders(@CurrentUser() user: RequestUser) {
    return this.payments.orders(user.id);
  }

  @Get("me/entitlements")
  myEntitlements(@CurrentUser() user: RequestUser) {
    return this.entitlements.list(user.id);
  }

  @Get("me/entitlements/:templateId")
  templateAccess(@CurrentUser() user: RequestUser, @Param("templateId", uuid) templateId: string) {
    return this.entitlements.access(user.id, templateId);
  }

  @Public()
  @Get("bundles")
  listBundles() {
    return this.bundles.list();
  }

  @Public()
  @Get("bundles/:slug")
  bundle(@Param("slug", new ZodPipe(slugParam)) slug: string) {
    return this.bundles.get(slug);
  }

  @Get("admin/bundles")
  @RequirePermissions({ bundle: ["read"] })
  adminBundles() {
    return this.bundles.adminList();
  }

  @Post("admin/bundles")
  @RequirePermissions({ bundle: ["manage"] })
  createBundle(@CurrentUser() user: RequestUser, @Body(new ZodPipe(bundleBody)) body: z.infer<typeof bundleBody>) {
    return this.bundles.create(user.id, body);
  }

  @Patch("admin/bundles/:id")
  @RequirePermissions({ bundle: ["manage"] })
  updateBundle(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Body(new ZodPipe(bundlePatch)) body: z.infer<typeof bundlePatch>,
  ) {
    return this.bundles.update(user.id, id, body);
  }

  @Post("admin/payments/:reference/reconcile")
  @RequirePermissions({ payment: ["reconcile"] })
  @HttpCode(200)
  reconcile(@CurrentUser() user: RequestUser, @Param("reference") reference: string) {
    return this.payments.reconcile(referenceBody.parse({ reference }).reference, user.id);
  }
}

@Module({
  imports: [CampaignsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, EntitlementsService, BundlesService, PaystackClient],
  exports: [EntitlementsService, PaymentsService],
})
export class PaymentsModule {}
