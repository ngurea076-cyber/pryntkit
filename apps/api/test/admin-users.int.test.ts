/**
 * Integration tests against a real PostgreSQL database.
 * Requires TEST_DATABASE_URL pointing at a disposable, migrated database:
 *   DATABASE_URL=$TEST_DATABASE_URL pnpm db:deploy
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AdminUsersService } from "../src/admin/users/admin-users.service.js";
import { AuditService } from "../src/audit/audit.service.js";
import type { AuthenticatedRequest } from "../src/auth/auth.types.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;
const req = { ip: "127.0.0.1", headers: { "user-agent": "vitest" } } as unknown as AuthenticatedRequest;

describe.skipIf(!url)("AdminUsersService (database)", () => {
  let prisma: PrismaClient;
  let service: AdminUsersService;

  const createUser = (role: string) =>
    prisma.user.create({
      data: { id: randomUUID(), name: `Test ${role}`, email: `${randomUUID()}@test.local`, role, emailVerified: true },
    });

  beforeAll(() => {
    prisma = createPrismaClient(url);
    service = new AdminUsersService(prisma, new AuditService(prisma));
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("assigns staff roles and writes an audit record in the same transaction", async () => {
    const admin = await createUser("super_admin");
    const target = await createUser("customer");

    const result = await service.setRoles(admin.id, target.id, ["print_operator", "customer", "support_agent"], req);

    expect(result.roles).toEqual(["print_operator", "support_agent"]);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { resourceId: target.id } });
    expect(audit).toMatchObject({ actorId: admin.id, action: "user.roles.update", ipAddress: "127.0.0.1" });
    expect(audit.metadata).toEqual({ before: ["customer"], after: ["print_operator", "support_agent"] });
  });

  it("refuses to remove the last Super Admin", async () => {
    const admin = await createUser("super_admin");
    const other = await createUser("super_admin");
    await service.setRoles(admin.id, other.id, ["customer"], req);
    // `admin` is now the only Super Admin: they cannot demote themselves, and nobody else can either.
    await expect(service.setRoles(admin.id, admin.id, ["customer"], req)).rejects.toThrow(/own Super Admin/);
    const promoted = await createUser("customer");
    await service.setRoles(admin.id, promoted.id, ["finance_manager"], req);
    await expect(service.setRoles(promoted.id, admin.id, ["customer"], req)).rejects.toThrow(/At least one Super Admin/);
  });

  it("filters by whole role tokens and paginates", async () => {
    await createUser("print_operator");
    await createUser("print_manager,support_agent");
    await createUser("customer");

    const operators = await service.list({ role: "print_operator", page: 1, pageSize: 25, staffOnly: false });
    expect(operators.data.map((u) => u.roles)).toEqual([["print_operator"]]);

    const support = await service.list({ role: "support_agent", page: 1, pageSize: 25, staffOnly: false });
    expect(support.pagination.total).toBe(1);

    const page = await service.list({ page: 2, pageSize: 2, staffOnly: false });
    expect(page.pagination).toMatchObject({ total: 3, totalPages: 2 });
    expect(page.data).toHaveLength(1);
  });
});
