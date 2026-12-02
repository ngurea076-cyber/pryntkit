import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Post, Res } from "@nestjs/common";
import type { Response } from "express";
import type { z } from "zod";
import { TemplateAssetsModule } from "../admin/assets/template-assets.controller.js";
import { CurrentUser, RequirePermissions } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";
import { slugParam } from "../catalog/catalog.schemas.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { PaymentsModule } from "../payments/payments.controller.js";
import { inviteBody, TemplateSharesService } from "./template-shares.service.js";

const uuid = new ParseUUIDPipe();

@Controller()
export class TemplateSharesController {
  constructor(private readonly shares: TemplateSharesService) {}

  // Admin: invitations to a private template.
  @Get("admin/templates/:id/shares")
  @RequirePermissions({ template: ["update"] })
  list(@Param("id", uuid) id: string) {
    return this.shares.list(id);
  }

  @Post("admin/templates/:id/shares")
  @RequirePermissions({ template: ["update"] })
  invite(@CurrentUser() u: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(inviteBody)) body: z.infer<typeof inviteBody>) {
    return this.shares.invite(u.id, id, body);
  }

  @Delete("admin/templates/:id/shares/:shareId")
  @RequirePermissions({ template: ["update"] })
  revoke(@Param("id", uuid) id: string, @Param("shareId", uuid) shareId: string) {
    return this.shares.revoke(id, shareId);
  }

  // Invitee: private templates shared with the signed-in user.
  @Get("me/shared-templates")
  mine(@CurrentUser() u: RequestUser) {
    return this.shares.sharedWithMe(u.id);
  }

  @Get("me/shared-templates/:slug")
  detail(@CurrentUser() u: RequestUser, @Param("slug", new ZodPipe(slugParam)) slug: string) {
    return this.shares.sharedDetail(u.id, slug);
  }

  @Get("me/shared-templates/:slug/preview.svg")
  async preview(@CurrentUser() u: RequestUser, @Param("slug", new ZodPipe(slugParam)) slug: string, @Res() res: Response) {
    const svg = await this.shares.sharedPreviewSvg(u.id, slug);
    res
      .status(200)
      .setHeader("Content-Type", "image/svg+xml; charset=utf-8")
      .setHeader("Cache-Control", "private, max-age=300")
      .setHeader("X-Content-Type-Options", "nosniff")
      .setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:")
      .send(svg);
  }
}

@Module({
  imports: [PaymentsModule, TemplateAssetsModule],
  controllers: [TemplateSharesController],
  providers: [TemplateSharesService],
  exports: [TemplateSharesService],
})
export class TemplateSharesModule {}
