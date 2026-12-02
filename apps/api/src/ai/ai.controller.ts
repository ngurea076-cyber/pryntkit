import { Body, Controller, Get, HttpCode, Module, Post } from "@nestjs/common";
import { isStaff } from "@pryntkit/auth/permissions";
import type { z } from "zod";
import { CurrentUser, Public } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { aiTextBody, AiService } from "./ai.service.js";

@Controller("ai")
export class AiController {
  constructor(private readonly ai: AiService) {}

  /** Whether the "Write for me" buttons should be shown. */
  @Public()
  @Get("config")
  config() {
    return this.ai.config();
  }

  /** Three suggestions for a text field (signed-in users, daily limit). */
  @Post("text")
  @HttpCode(200)
  text(@CurrentUser() user: RequestUser, @Body(new ZodPipe(aiTextBody)) body: z.infer<typeof aiTextBody>) {
    return this.ai.generate({ id: user.id, isStaff: isStaff(user.role) }, body);
  }
}

@Module({ controllers: [AiController], providers: [AiService] })
export class AiModule {}
