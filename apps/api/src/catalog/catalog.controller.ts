import { Controller, Get, Header, Module, Param, Query } from "@nestjs/common";
import type { z } from "zod";
import { Public } from "../auth/auth.decorators.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import {
  featuredQuery,
  listTemplatesQuery,
  slugParam,
  suggestionsQuery,
  type ListTemplatesQuery,
} from "./catalog.schemas.js";
import { CatalogService } from "./catalog.service.js";

const PUBLIC_CACHE = "public, max-age=30, stale-while-revalidate=120";

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get("categories")
  @Header("Cache-Control", PUBLIC_CACHE)
  categories() {
    return this.catalog.categories();
  }

  @Public()
  @Get("templates")
  @Header("Cache-Control", PUBLIC_CACHE)
  list(@Query(new ZodPipe(listTemplatesQuery)) query: ListTemplatesQuery) {
    return this.catalog.list(query);
  }

  @Public()
  @Get("templates/featured")
  @Header("Cache-Control", PUBLIC_CACHE)
  featured(@Query(new ZodPipe(featuredQuery)) query: z.infer<typeof featuredQuery>) {
    return this.catalog.featured(query.limit);
  }

  @Public()
  @Get("templates/suggestions")
  @Header("Cache-Control", PUBLIC_CACHE)
  suggestions(@Query(new ZodPipe(suggestionsQuery)) query: z.infer<typeof suggestionsQuery>) {
    return this.catalog.suggestions(query.q);
  }

  /** Guest editing of free templates; signing in is only needed to save and download. */
  @Public()
  @Get("templates/:slug/editor")
  @Header("Cache-Control", PUBLIC_CACHE)
  editor(@Param("slug", new ZodPipe(slugParam)) slug: string) {
    return this.catalog.editor(slug);
  }

  @Public()
  @Get("templates/:slug")
  @Header("Cache-Control", PUBLIC_CACHE)
  detail(@Param("slug", new ZodPipe(slugParam)) slug: string) {
    return this.catalog.detail(slug);
  }
}

@Module({ controllers: [CatalogController], providers: [CatalogService] })
export class CatalogModule {}
