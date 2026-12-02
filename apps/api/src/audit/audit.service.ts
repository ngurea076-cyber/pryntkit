import { Global, Inject, Injectable, Module } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { PRISMA } from "../prisma/prisma.service.js";

export interface AuditEntry {
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Prisma.InputJsonValue;
  request?: Pick<AuthenticatedRequest, "ip" | "headers">;
}

type AuditWriter = Pick<PrismaClient, "auditLog"> | Prisma.TransactionClient;

@Injectable()
export class AuditService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Pass `tx` to write the audit record in the same transaction as the change it describes. */
  async record(entry: AuditEntry, tx: AuditWriter = this.prisma): Promise<void> {
    const userAgent = entry.request?.headers["user-agent"];
    await tx.auditLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        metadata: entry.metadata,
        ipAddress: entry.request?.ip ?? null,
        userAgent: typeof userAgent === "string" ? userAgent.slice(0, 512) : null,
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
