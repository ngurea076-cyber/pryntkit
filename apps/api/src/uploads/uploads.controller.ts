import {
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { memoryStorage } from "multer";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";
import { MAX_UPLOAD_BYTES, UploadsService } from "./uploads.service.js";

const uuid = new ParseUUIDPipe();

@Controller("uploads")
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      // Hard limit at the parser (one file, bounded size, no extra fields).
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 },
    }),
  )
  create(@CurrentUser() user: RequestUser, @UploadedFile() file?: Express.Multer.File) {
    return this.uploads.create(user.id, file);
  }

  @Get()
  list(@CurrentUser() user: RequestUser) {
    return this.uploads.list(user.id);
  }

  @Get(":id/content")
  async content(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Query("size") size: string | undefined,
    @Res() res: Response,
  ) {
    const obj = await this.uploads.content(user.id, id, size === "thumb" ? "thumb" : "full");
    res
      .status(200)
      .setHeader("Content-Type", obj.contentType)
      .setHeader("Content-Length", String(obj.body.length))
      .setHeader("Cache-Control", "private, max-age=3600")
      .setHeader("X-Content-Type-Options", "nosniff")
      .setHeader("Content-Security-Policy", "default-src 'none'")
      .send(obj.body);
  }

  @Delete(":id")
  remove(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.uploads.remove(user.id, id);
  }
}

@Module({ controllers: [UploadsController], providers: [UploadsService], exports: [UploadsService] })
export class UploadsModule {}
