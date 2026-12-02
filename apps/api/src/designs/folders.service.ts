import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { PRISMA } from "../prisma/prisma.service.js";

export const MAX_FOLDERS_PER_USER = 100;

export const folderBody = z.object({ name: z.string().trim().min(1, "Name is required").max(60) });
export const deleteFolderQuery = z.object({
  /** "1" deletes the designs inside too; requires `confirm` to equal the folder name. */
  deleteDesigns: z.enum(["0", "1"]).default("0"),
  confirm: z.string().max(60).optional(),
});
export const moveBody = z.object({ folderId: z.uuid().nullable() });

const isUnique = (e: unknown) => (e as { code?: string })?.code === "P2002";

@Injectable()
export class DesignFoldersService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async list(userId: string) {
    const [folders, unfiled] = await Promise.all([
      this.prisma.designFolder.findMany({
        where: { userId },
        orderBy: { name: "asc" },
        select: { id: true, name: true, updatedAt: true, _count: { select: { designs: true } } },
      }),
      this.prisma.design.count({ where: { userId, folderId: null } }),
    ]);
    return {
      data: folders.map((f) => ({ id: f.id, name: f.name, updatedAt: f.updatedAt, designCount: f._count.designs })),
      unfiledCount: unfiled,
    };
  }

  async create(userId: string, name: string) {
    if ((await this.prisma.designFolder.count({ where: { userId } })) >= MAX_FOLDERS_PER_USER) {
      throw new ConflictException(`You can have up to ${MAX_FOLDERS_PER_USER} folders`);
    }
    try {
      return await this.prisma.designFolder.create({ data: { userId, name }, select: { id: true, name: true } });
    } catch (e) {
      if (isUnique(e)) throw new ConflictException("You already have a folder with that name");
      throw e;
    }
  }

  private async owned(userId: string, id: string) {
    const folder = await this.prisma.designFolder.findFirst({ where: { id, userId } });
    if (!folder) throw new NotFoundException("Folder not found");
    return folder;
  }

  async rename(userId: string, id: string, name: string) {
    await this.owned(userId, id);
    try {
      return await this.prisma.designFolder.update({ where: { id }, data: { name }, select: { id: true, name: true } });
    } catch (e) {
      if (isUnique(e)) throw new ConflictException("You already have a folder with that name");
      throw e;
    }
  }

  /**
   * By default the folder is removed and its designs become unfiled. Deleting the designs as well
   * must be requested explicitly and confirmed by typing the folder name.
   */
  async remove(userId: string, id: string, query: z.infer<typeof deleteFolderQuery>) {
    const folder = await this.owned(userId, id);
    if (query.deleteDesigns === "1" && query.confirm !== folder.name) {
      throw new BadRequestException("Type the folder name to confirm deleting its designs");
    }
    return this.prisma.$transaction(async (tx) => {
      let deletedDesigns = 0;
      if (query.deleteDesigns === "1") {
        deletedDesigns = (await tx.design.deleteMany({ where: { userId, folderId: id } })).count;
      }
      await tx.designFolder.delete({ where: { id } });
      return { deleted: true, deletedDesigns };
    });
  }

  async move(userId: string, designId: string, folderId: string | null) {
    const design = await this.prisma.design.findFirst({ where: { id: designId, userId }, select: { id: true } });
    if (!design) throw new NotFoundException("Design not found");
    if (folderId) await this.owned(userId, folderId);
    // updatedAt is intentionally untouched: moving isn't editing.
    await this.prisma.$executeRaw`UPDATE "designs" SET "folderId" = ${folderId}::uuid WHERE "id" = ${designId}::uuid AND "userId" = ${userId}::uuid`;
    return { id: designId, folderId };
  }
}
