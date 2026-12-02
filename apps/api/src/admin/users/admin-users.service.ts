import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { parseRoles, ROLE_NAMES, type RoleName, serializeRoles } from "@pryntkit/auth/permissions";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../../audit/audit.service.js";
import type { AuthenticatedRequest } from "../../auth/auth.types.js";
import { PRISMA } from "../../prisma/prisma.service.js";

export const listUsersQuery = z.object({
  search: z.string().trim().max(200).optional(),
  role: z.enum(ROLE_NAMES).optional(),
  staffOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListUsersQuery = z.infer<typeof listUsersQuery>;

export const setRolesBody = z.object({
  roles: z.array(z.enum(ROLE_NAMES)).min(1).max(ROLE_NAMES.length),
});

/** Role column stores a comma-separated list; match a whole role token, not a substring. */
function roleTokenFilter(role: RoleName): Prisma.UserWhereInput {
  return {
    OR: [
      { role },
      { role: { startsWith: `${role},` } },
      { role: { endsWith: `,${role}` } },
      { role: { contains: `,${role},` } },
    ],
  };
}

@Injectable()
export class AdminUsersService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQuery) {
    const and: Prisma.UserWhereInput[] = [];
    if (query.search) {
      and.push({
        OR: [
          { email: { contains: query.search, mode: "insensitive" } },
          { name: { contains: query.search, mode: "insensitive" } },
        ],
      });
    }
    if (query.role) and.push(roleTokenFilter(query.role));
    if (query.staffOnly) and.push({ NOT: { role: "customer" } });
    const where: Prisma.UserWhereInput = and.length ? { AND: and } : {};

    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          emailVerified: true,
          role: true,
          banned: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      data: users.map((u) => ({ ...u, roles: parseRoles(u.role) })),
      pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) },
    };
  }

  async setRoles(actorId: string, targetId: string, requested: RoleName[], request: AuthenticatedRequest) {
    const roles = parseRoles(serializeRoles(requested));
    // "customer" is implied when no staff role is present; it is not combined with staff roles.
    const normalized: RoleName[] = roles.length > 1 ? roles.filter((r) => r !== "customer") : roles;

    return this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({ where: { id: targetId }, select: { id: true, role: true } });
        if (!target) throw new NotFoundException("User not found");

        const before = parseRoles(target.role);
        const removingSuperAdmin = before.includes("super_admin") && !normalized.includes("super_admin");
        if (removingSuperAdmin) {
          if (targetId === actorId) {
            throw new BadRequestException("You cannot remove your own Super Admin role");
          }
          const superAdmins = await tx.user.count({ where: roleTokenFilter("super_admin") });
          if (superAdmins <= 1) throw new ConflictException("At least one Super Admin must remain");
        }

        const updated = await tx.user.update({
          where: { id: targetId },
          data: { role: serializeRoles(normalized) },
          select: { id: true, role: true },
        });

        await this.audit.record(
          {
            actorId,
            action: "user.roles.update",
            resourceType: "user",
            resourceId: targetId,
            metadata: { before, after: normalized },
            request,
          },
          tx,
        );

        return { id: updated.id, roles: parseRoles(updated.role) };
      },
      { isolationLevel: "Serializable" },
    );
  }
}
