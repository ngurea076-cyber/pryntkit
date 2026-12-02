import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Res } from "@nestjs/common";
import { DesignFoldersService, deleteFolderQuery, folderBody, moveBody } from "./folders.service.js";
import type { Response } from "express";
import type { z } from "zod";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { PaymentsModule } from "../payments/payments.controller.js";
import { UploadsModule } from "../uploads/uploads.controller.js";
import { TemplateAssetsModule } from "../admin/assets/template-assets.controller.js";
import { TemplateSharesModule } from "../sharing/template-shares.controller.js";
import {
  createDesignBody,
  DesignsService,
  exportQuery,
  listDesignsQuery,
  qrValidateBody,
  restoreBody,
  updateDesignBody,
} from "./designs.service.js";

const uuid = new ParseUUIDPipe();

@Controller("designs")
export class DesignsController {
  constructor(
    private readonly designs: DesignsService,
    private readonly folders: DesignFoldersService,
  ) {}

  @Get()
  list(@CurrentUser() user: RequestUser, @Query(new ZodPipe(listDesignsQuery)) query: z.infer<typeof listDesignsQuery>) {
    return this.designs.list(user.id, query);
  }

  @Post(":id/move")
  @HttpCode(200)
  move(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(moveBody)) body: z.infer<typeof moveBody>) {
    return this.folders.move(user.id, id, body.folderId);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body(new ZodPipe(createDesignBody)) body: z.infer<typeof createDesignBody>) {
    return this.designs.create(user.id, body.templateId, { values: body.values, title: body.title });
  }

  @Get(":id")
  get(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.designs.get(user.id, id);
  }

  @Patch(":id")
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Body(new ZodPipe(updateDesignBody)) body: z.infer<typeof updateDesignBody>,
  ) {
    return this.designs.update(user.id, id, body);
  }

  @Delete(":id")
  remove(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.designs.remove(user.id, id);
  }

  @Post(":id/duplicate")
  duplicate(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.designs.duplicate(user.id, id);
  }

  @Get(":id/revisions")
  revisions(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.designs.revisions(user.id, id);
  }

  @Post(":id/revisions/restore")
  @HttpCode(200)
  restore(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Body(new ZodPipe(restoreBody)) body: z.infer<typeof restoreBody>,
  ) {
    return this.designs.restore(user.id, id, body);
  }

  @Post(":id/qr/validate")
  @HttpCode(200)
  validateQr(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Body(new ZodPipe(qrValidateBody)) body: z.infer<typeof qrValidateBody>,
  ) {
    return this.designs.validateQr(user.id, id, body);
  }

  @Get(":id/export")
  async export(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Query(new ZodPipe(exportQuery)) query: z.infer<typeof exportQuery>,
    @Res() res: Response,
  ) {
    const file = await this.designs.export(user.id, id, query);
    res
      .status(200)
      .setHeader("Content-Type", file.contentType)
      .setHeader("Content-Disposition", `attachment; filename="${file.filename}"`)
      .setHeader("Content-Length", String(file.body.length))
      .setHeader("Cache-Control", "private, no-store")
      .setHeader("X-Content-Type-Options", "nosniff")
      // Downloaded SVGs must never execute anything if opened directly.
      .setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:")
      .send(file.body);
  }
}

@Controller("design-folders")
export class DesignFoldersController {
  constructor(private readonly folders: DesignFoldersService) {}

  @Get()
  list(@CurrentUser() user: RequestUser) {
    return this.folders.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body(new ZodPipe(folderBody)) body: z.infer<typeof folderBody>) {
    return this.folders.create(user.id, body.name);
  }

  @Patch(":id")
  rename(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(folderBody)) body: z.infer<typeof folderBody>) {
    return this.folders.rename(user.id, id, body.name);
  }

  @Delete(":id")
  remove(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Query(new ZodPipe(deleteFolderQuery)) query: z.infer<typeof deleteFolderQuery>) {
    return this.folders.remove(user.id, id, query);
  }
}

@Module({
  imports: [PaymentsModule, UploadsModule, TemplateAssetsModule, TemplateSharesModule],
  controllers: [DesignsController, DesignFoldersController],
  providers: [DesignsService, DesignFoldersService],
})
export class DesignsModule {}
