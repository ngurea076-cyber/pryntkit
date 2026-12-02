import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { OptionalUser, Public, RequirePermissions } from "../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { PRISMA } from "../prisma/prisma.service.js";

export const CONTACT_TOPICS = ["general", "templates", "printing", "payments", "partnerships", "other"] as const;
export const CONTACT_LIMIT_PER_HOUR = 5;

export const contactBody = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^\+?[0-9 ]{9,20}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(10, "Please write at least 10 characters").max(4000),
  /** Honeypot — real users never fill this hidden field. */
  website: z.string().max(0).optional(),
});

const listQuery = z.object({
  status: z.enum(["NEW", "READ", "ARCHIVED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
const statusBody = z.object({ status: z.enum(["NEW", "READ", "ARCHIVED"]) });

@Injectable()
export class ContactService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async submit(input: z.infer<typeof contactBody>, ip: string | null, userId: string | null) {
    if (ip) {
      const recent = await this.prisma.contactMessage.count({
        where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
      });
      if (recent >= CONTACT_LIMIT_PER_HOUR) {
        throw new HttpException("Too many messages. Please try again later.", HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    const row = await this.prisma.contactMessage.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        phone: input.phone ?? null,
        topic: input.topic,
        message: input.message,
        ipAddress: ip,
        userId,
      },
      select: { id: true, createdAt: true },
    });
    return { id: row.id, received: true };
  }

  async list(query: z.infer<typeof listQuery>) {
    const where = query.status ? { status: query.status } : {};
    const pageSize = 25;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.contactMessage.count({ where }),
      this.prisma.contactMessage.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * pageSize,
        take: pageSize,
        select: { id: true, name: true, email: true, phone: true, topic: true, message: true, status: true, createdAt: true },
      }),
    ]);
    return { data, pagination: { page: query.page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
  }

  async setStatus(id: string, status: z.infer<typeof statusBody>["status"]) {
    return this.prisma.contactMessage.update({ where: { id }, data: { status }, select: { id: true, status: true } });
  }
}

@Controller()
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  @Public()
  @Post("contact")
  submit(
    @Body(new ZodPipe(contactBody)) body: z.infer<typeof contactBody>,
    @Req() req: AuthenticatedRequest,
    @OptionalUser() user: RequestUser | null,
  ) {
    return this.contact.submit(body, req.ip ?? null, user?.id ?? null);
  }

  @Get("admin/contact-messages")
  @RequirePermissions({ support: ["read"] })
  list(@Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>) {
    return this.contact.list(query);
  }

  @Patch("admin/contact-messages/:id")
  @RequirePermissions({ support: ["reply"] })
  setStatus(@Param("id", new ParseUUIDPipe()) id: string, @Body(new ZodPipe(statusBody)) body: z.infer<typeof statusBody>) {
    return this.contact.setStatus(id, body.status);
  }
}

@Module({ controllers: [ContactController], providers: [ContactService] })
export class ContactModule {}
