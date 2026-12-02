import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put } from "@nestjs/common";
import type { z } from "zod";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { collectionBody, EngagementService, preferencesBody } from "./engagement.service.js";

const uuid = new ParseUUIDPipe();

@Controller("me")
export class MyEngagementController {
  constructor(private readonly engagement: EngagementService) {}

  @Get("favorites")
  favorites(@CurrentUser() user: RequestUser) {
    return this.engagement.favorites(user.id);
  }

  @Get("favorites/ids")
  favoriteIds(@CurrentUser() user: RequestUser) {
    return this.engagement.favoriteIds(user.id);
  }

  @Put("favorites/:templateId")
  addFavorite(@CurrentUser() user: RequestUser, @Param("templateId", uuid) templateId: string) {
    return this.engagement.addFavorite(user.id, templateId);
  }

  @Delete("favorites/:templateId")
  removeFavorite(@CurrentUser() user: RequestUser, @Param("templateId", uuid) templateId: string) {
    return this.engagement.removeFavorite(user.id, templateId);
  }

  @Get("recently-viewed")
  recentlyViewed(@CurrentUser() user: RequestUser) {
    return this.engagement.recentlyViewed(user.id);
  }

  @Post("recently-viewed/:templateId")
  @HttpCode(200)
  recordView(@CurrentUser() user: RequestUser, @Param("templateId", uuid) templateId: string) {
    return this.engagement.recordView(user.id, templateId);
  }

  @Delete("recently-viewed/:templateId")
  removeRecentlyViewed(@CurrentUser() user: RequestUser, @Param("templateId", uuid) templateId: string) {
    return this.engagement.removeRecentlyViewed(user.id, templateId);
  }

  @Delete("recently-viewed")
  clearRecentlyViewed(@CurrentUser() user: RequestUser) {
    return this.engagement.clearRecentlyViewed(user.id);
  }

  @Get("preferences")
  preferences(@CurrentUser() user: RequestUser) {
    return this.engagement.preferences(user.id);
  }

  @Patch("preferences")
  updatePreferences(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(preferencesBody)) body: z.infer<typeof preferencesBody>,
  ) {
    return this.engagement.updatePreferences(user.id, body);
  }

  @Get("collections/containing/:templateId")
  containing(@CurrentUser() user: RequestUser, @Param("templateId", uuid) templateId: string) {
    return this.engagement.collectionsContaining(user.id, templateId);
  }
}

@Controller("collections")
export class CollectionsController {
  constructor(private readonly engagement: EngagementService) {}

  @Get()
  list(@CurrentUser() user: RequestUser) {
    return this.engagement.collections(user.id);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body(new ZodPipe(collectionBody)) body: z.infer<typeof collectionBody>) {
    return this.engagement.createCollection(user.id, body);
  }

  @Get(":id")
  get(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.engagement.collection(user.id, id);
  }

  @Patch(":id")
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Body(new ZodPipe(collectionBody)) body: z.infer<typeof collectionBody>,
  ) {
    return this.engagement.updateCollection(user.id, id, body);
  }

  @Delete(":id")
  remove(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.engagement.deleteCollection(user.id, id);
  }

  @Post(":id/templates/:templateId")
  addTemplate(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Param("templateId", uuid) templateId: string,
  ) {
    return this.engagement.addToCollection(user.id, id, templateId);
  }

  @Delete(":id/templates/:templateId")
  removeTemplate(
    @CurrentUser() user: RequestUser,
    @Param("id", uuid) id: string,
    @Param("templateId", uuid) templateId: string,
  ) {
    return this.engagement.removeFromCollection(user.id, id, templateId);
  }
}

@Module({ controllers: [MyEngagementController, CollectionsController], providers: [EngagementService] })
export class EngagementModule {}
