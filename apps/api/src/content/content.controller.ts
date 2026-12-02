import { Body, Controller, Delete, Get, Header, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query } from "@nestjs/common";
import type { z } from "zod";
import { CurrentUser, Public, RequirePermissions } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";
import { slugParam } from "../catalog/catalog.schemas.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { blogBody, blogListQuery, blogPatch, categoryBody, categoryPatch, ContentService } from "./content.service.js";

const uuid = new ParseUUIDPipe();
const PUBLIC_CACHE = "public, max-age=30, stale-while-revalidate=120";

@Controller()
export class ContentController {
  constructor(private readonly content: ContentService) {}

  // Settings: public read, admin write (permission depends on the key).
  @Public()
  @Get("settings/:key")
  @Header("Cache-Control", PUBLIC_CACHE)
  setting(@Param("key") key: string) {
    return this.content.getSetting(key);
  }

  @Get("admin/settings/:key")
  adminSetting(@CurrentUser() u: RequestUser, @Param("key") key: string) {
    return this.content.adminSetting({ role: u.role ?? "" }, key);
  }

  @Put("admin/settings/:key")
  saveSetting(@CurrentUser() u: RequestUser, @Param("key") key: string, @Body() body: { value?: unknown }) {
    return this.content.putSetting({ id: u.id, role: u.role ?? "" }, key, body?.value);
  }

  @Delete("admin/settings/:key")
  resetSetting(@CurrentUser() u: RequestUser, @Param("key") key: string) {
    return this.content.resetSetting({ role: u.role ?? "" }, key);
  }

  // Blog.
  @Public()
  @Get("blog")
  @Header("Cache-Control", PUBLIC_CACHE)
  posts(@Query(new ZodPipe(blogListQuery)) q: z.infer<typeof blogListQuery>) {
    return this.content.publishedPosts(q.category);
  }

  @Public()
  @Get("blog/:slug")
  @Header("Cache-Control", PUBLIC_CACHE)
  post(@Param("slug", new ZodPipe(slugParam)) slug: string) {
    return this.content.publishedPost(slug);
  }

  @Get("admin/blog")
  @RequirePermissions({ campaign: ["read"] })
  adminPosts() {
    return this.content.adminPosts();
  }

  @Get("admin/blog/:id")
  @RequirePermissions({ campaign: ["read"] })
  adminPost(@Param("id", uuid) id: string) {
    return this.content.adminPost(id);
  }

  @Post("admin/blog")
  @RequirePermissions({ campaign: ["manage"] })
  createPost(@Body(new ZodPipe(blogBody)) b: z.infer<typeof blogBody>) {
    return this.content.createPost(b);
  }

  @Patch("admin/blog/:id")
  @RequirePermissions({ campaign: ["manage"] })
  updatePost(@Param("id", uuid) id: string, @Body(new ZodPipe(blogPatch)) b: z.infer<typeof blogPatch>) {
    return this.content.updatePost(id, b);
  }

  @Delete("admin/blog/:id")
  @RequirePermissions({ campaign: ["manage"] })
  deletePost(@Param("id", uuid) id: string) {
    return this.content.deletePost(id);
  }

  // Template categories.
  @Get("admin/categories")
  @RequirePermissions({ template: ["read"] })
  categories() {
    return this.content.adminCategories();
  }

  @Post("admin/categories")
  @RequirePermissions({ category: ["manage"] })
  createCategory(@Body(new ZodPipe(categoryBody)) b: z.infer<typeof categoryBody>) {
    return this.content.createCategory(b);
  }

  @Patch("admin/categories/:id")
  @RequirePermissions({ category: ["manage"] })
  updateCategory(@Param("id", uuid) id: string, @Body(new ZodPipe(categoryPatch)) b: z.infer<typeof categoryPatch>) {
    return this.content.updateCategory(id, b);
  }

  @Delete("admin/categories/:id")
  @RequirePermissions({ category: ["manage"] })
  deleteCategory(@Param("id", uuid) id: string) {
    return this.content.deleteCategory(id);
  }
}

@Module({ controllers: [ContentController], providers: [ContentService] })
export class ContentModule {}
