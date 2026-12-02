import { Body, Controller, Get, Header, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Req } from "@nestjs/common";
import type { z } from "zod";
import { CurrentUser, Public, RequirePermissions } from "../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { campaignBody, CampaignsService, quoteBody } from "./campaigns.service.js";

@Controller()
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  /** Active automatic offers for display on the site. */
  @Public()
  @Get("offers")
  @Header("Cache-Control", "public, max-age=30")
  offers() {
    return this.campaigns.publicOffers();
  }

  /** Price breakdown for the signed-in customer, optionally with a coupon code. */
  @Post("campaigns/validate")
  @HttpCode(200)
  async validate(@CurrentUser() user: RequestUser, @Body(new ZodPipe(quoteBody)) body: z.infer<typeof quoteBody>) {
    const item = await this.campaigns.itemFor(body);
    return this.campaigns.quote(user.id, item, body.code);
  }

  @Get("admin/campaigns")
  @RequirePermissions({ campaign: ["read"] })
  list() {
    return this.campaigns.adminList();
  }

  @Post("admin/campaigns")
  @RequirePermissions({ campaign: ["manage"] })
  create(@CurrentUser() u: RequestUser, @Body(new ZodPipe(campaignBody)) b: z.infer<typeof campaignBody>, @Req() req: AuthenticatedRequest) {
    return this.campaigns.create(u.id, b, req);
  }

  @Patch("admin/campaigns/:id")
  @RequirePermissions({ campaign: ["manage"] })
  update(
    @CurrentUser() u: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(campaignBody)) b: z.infer<typeof campaignBody>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.campaigns.update(u.id, id, b, req);
  }
}

@Module({ controllers: [CampaignsController], providers: [CampaignsService], exports: [CampaignsService] })
export class CampaignsModule {}
