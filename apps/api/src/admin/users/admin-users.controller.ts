import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Query, Req } from "@nestjs/common";
import type { z } from "zod";
import { CurrentUser, RequirePermissions } from "../../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../../auth/auth.types.js";
import { ZodPipe } from "../../common/zod-validation.pipe.js";
import { AdminUsersService, listUsersQuery, setRolesBody, type ListUsersQuery } from "./admin-users.service.js";

@Controller("admin/users")
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @RequirePermissions({ customer: ["read"] })
  list(@Query(new ZodPipe(listUsersQuery)) query: ListUsersQuery) {
    return this.users.list(query);
  }

  @Patch(":id/roles")
  @RequirePermissions({ role: ["assign"] })
  setRoles(
    @CurrentUser() actor: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(setRolesBody)) body: z.infer<typeof setRolesBody>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.users.setRoles(actor.id, id, body.roles, req);
  }
}

@Module({ controllers: [AdminUsersController], providers: [AdminUsersService] })
export class AdminUsersModule {}
