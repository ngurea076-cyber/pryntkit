import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { listingImage } from "../admin/assets/template-thumbnail.js";
import { cardSelect, published, toCard } from "../catalog/catalog.service.js";
import { PRISMA } from "../prisma/prisma.service.js";

export const RECENTLY_VIEWED_LIMIT = 30;
export const MAX_COLLECTIONS_PER_USER = 50;
export const MAX_ITEMS_PER_COLLECTION = 200;

export const collectionBody = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  description: z.string().trim().max(280).nullish(),
});
export const preferencesBody = z.object({ recentlyViewedEnabled: z.boolean() });

const P2002 = (e: unknown) => (e as { code?: string })?.code === "P2002";

/**
 * Favorites, recently viewed and collections. Every query is scoped by `userId`,
 * so a user can never read or modify another user's data.
 */
@Injectable()
export class EngagementService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private async assertPublishedTemplate(templateId: string): Promise<void> {
    const exists = await this.prisma.template.count({ where: { ...published, id: templateId } });
    if (!exists) throw new NotFoundException("Template not found");
  }

  // ── Favorites ──────────────────────────────────────────────

  async favorites(userId: string) {
    const rows = await this.prisma.favorite.findMany({
      where: { userId, template: published },
      orderBy: { createdAt: "desc" },
      select: { template: { select: cardSelect } },
    });
    return { data: rows.map((r) => toCard(r.template)) };
  }

  async favoriteIds(userId: string) {
    const rows = await this.prisma.favorite.findMany({ where: { userId }, select: { templateId: true } });
    return { data: rows.map((r) => r.templateId) };
  }

  async addFavorite(userId: string, templateId: string) {
    await this.assertPublishedTemplate(templateId);
    await this.prisma.favorite.upsert({
      where: { userId_templateId: { userId, templateId } },
      create: { userId, templateId },
      update: {},
    });
    return { templateId, favorited: true };
  }

  async removeFavorite(userId: string, templateId: string) {
    await this.prisma.favorite.deleteMany({ where: { userId, templateId } });
    return { templateId, favorited: false };
  }

  // ── Recently viewed ───────────────────────────────────────

  async recentlyViewed(userId: string, limit = RECENTLY_VIEWED_LIMIT) {
    const rows = await this.prisma.recentlyViewedTemplate.findMany({
      where: { userId, template: published },
      orderBy: { lastViewedAt: "desc" },
      take: limit,
      select: { lastViewedAt: true, viewCount: true, template: { select: cardSelect } },
    });
    return {
      data: rows.map((r) => ({ ...toCard(r.template), lastViewedAt: r.lastViewedAt, viewCount: r.viewCount })),
    };
  }

  /** Upserts one row per user/template; respects the user's privacy preference. */
  async recordView(userId: string, templateId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { recentlyViewedEnabled: true },
    });
    await this.assertPublishedTemplate(templateId);

    await this.prisma.$transaction(async (tx) => {
      await tx.template.update({ where: { id: templateId }, data: { viewCount: { increment: 1 } } });
      if (!user.recentlyViewedEnabled) return;
      await tx.recentlyViewedTemplate.upsert({
        where: { userId_templateId: { userId, templateId } },
        create: { userId, templateId },
        update: { lastViewedAt: new Date(), viewCount: { increment: 1 } },
      });
      // Keep history bounded.
      const stale = await tx.recentlyViewedTemplate.findMany({
        where: { userId },
        orderBy: { lastViewedAt: "desc" },
        skip: RECENTLY_VIEWED_LIMIT,
        select: { templateId: true },
      });
      if (stale.length) {
        await tx.recentlyViewedTemplate.deleteMany({
          where: { userId, templateId: { in: stale.map((s) => s.templateId) } },
        });
      }
    });
    return { recorded: user.recentlyViewedEnabled };
  }

  async removeRecentlyViewed(userId: string, templateId: string) {
    await this.prisma.recentlyViewedTemplate.deleteMany({ where: { userId, templateId } });
    return { removed: true };
  }

  async clearRecentlyViewed(userId: string) {
    const { count } = await this.prisma.recentlyViewedTemplate.deleteMany({ where: { userId } });
    return { removed: count };
  }

  // ── Preferences ───────────────────────────────────────────

  async preferences(userId: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { recentlyViewedEnabled: true } });
  }

  async updatePreferences(userId: string, input: z.infer<typeof preferencesBody>) {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: { recentlyViewedEnabled: input.recentlyViewedEnabled },
        select: { recentlyViewedEnabled: true },
      });
      // Turning history off also deletes what was already recorded.
      if (!input.recentlyViewedEnabled) await tx.recentlyViewedTemplate.deleteMany({ where: { userId } });
      return updated;
    });
  }

  // ── Collections ───────────────────────────────────────────

  async collections(userId: string) {
    const rows = await this.prisma.templateCollection.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        description: true,
        updatedAt: true,
        _count: { select: { items: true } },
        items: {
          where: { template: published },
          orderBy: { addedAt: "desc" },
          take: 4,
          select: { template: { select: { id: true, previewUrl: true, thumbnailKey: true } } },
        },
      },
    });
    return {
      data: rows.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        updatedAt: c.updatedAt,
        itemCount: c._count.items,
        previews: c.items.map((i) => listingImage(i.template)),
      })),
    };
  }

  /** Collection ids that already contain a template — drives the "save to collection" checkboxes. */
  async collectionsContaining(userId: string, templateId: string) {
    const rows = await this.prisma.templateCollectionItem.findMany({
      where: { templateId, collection: { userId } },
      select: { collectionId: true },
    });
    return { data: rows.map((r) => r.collectionId) };
  }

  private async ownedCollection(userId: string, id: string) {
    const collection = await this.prisma.templateCollection.findFirst({ where: { id, userId } });
    // Same 404 whether it doesn't exist or belongs to someone else.
    if (!collection) throw new NotFoundException("Collection not found");
    return collection;
  }

  async collection(userId: string, id: string) {
    const collection = await this.ownedCollection(userId, id);
    const items = await this.prisma.templateCollectionItem.findMany({
      where: { collectionId: id, template: published },
      orderBy: { addedAt: "desc" },
      select: { template: { select: cardSelect } },
    });
    return {
      id: collection.id,
      name: collection.name,
      description: collection.description,
      templates: items.map((i) => toCard(i.template)),
    };
  }

  async createCollection(userId: string, input: z.infer<typeof collectionBody>) {
    const count = await this.prisma.templateCollection.count({ where: { userId } });
    if (count >= MAX_COLLECTIONS_PER_USER) {
      throw new ConflictException(`You can have up to ${MAX_COLLECTIONS_PER_USER} collections`);
    }
    try {
      return await this.prisma.templateCollection.create({
        data: { userId, name: input.name, description: input.description ?? null },
        select: { id: true, name: true, description: true },
      });
    } catch (e) {
      if (P2002(e)) throw new ConflictException("You already have a collection with that name");
      throw e;
    }
  }

  async updateCollection(userId: string, id: string, input: z.infer<typeof collectionBody>) {
    await this.ownedCollection(userId, id);
    try {
      return await this.prisma.templateCollection.update({
        where: { id },
        data: { name: input.name, description: input.description ?? null },
        select: { id: true, name: true, description: true },
      });
    } catch (e) {
      if (P2002(e)) throw new ConflictException("You already have a collection with that name");
      throw e;
    }
  }

  async deleteCollection(userId: string, id: string) {
    await this.ownedCollection(userId, id);
    await this.prisma.templateCollection.delete({ where: { id } });
    return { deleted: true };
  }

  async addToCollection(userId: string, id: string, templateId: string) {
    await this.ownedCollection(userId, id);
    await this.assertPublishedTemplate(templateId);
    const count = await this.prisma.templateCollectionItem.count({ where: { collectionId: id } });
    if (count >= MAX_ITEMS_PER_COLLECTION) {
      throw new ConflictException(`A collection can hold up to ${MAX_ITEMS_PER_COLLECTION} templates`);
    }
    await this.prisma.$transaction([
      this.prisma.templateCollectionItem.upsert({
        where: { collectionId_templateId: { collectionId: id, templateId } },
        create: { collectionId: id, templateId },
        update: {},
      }),
      this.prisma.templateCollection.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    return { collectionId: id, templateId, added: true };
  }

  async removeFromCollection(userId: string, id: string, templateId: string) {
    await this.ownedCollection(userId, id);
    await this.prisma.templateCollectionItem.deleteMany({ where: { collectionId: id, templateId } });
    return { collectionId: id, templateId, added: false };
  }
}
