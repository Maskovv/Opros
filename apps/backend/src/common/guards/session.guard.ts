import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import {
  AuthService,
  type SessionUser,
} from "../../features/auth/auth.service";
import { tokenFromCookie } from "../../features/auth/auth-input";
import { apiError } from "../api-error";

export interface SessionRequest extends Request {
  user: SessionUser;
}

@Injectable()
export class OptionalSessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const user = await this.auth.getUser(
      tokenFromCookie(request.headers.cookie),
    );
    if (user) request.user = user;
    return true;
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const user = await this.auth.getUser(
      tokenFromCookie(request.headers.cookie),
    );
    if (!user) throw apiError(401, "UNAUTHORIZED");
    request.user = user;
    return true;
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const user =
      request.user ??
      (await this.auth.getUser(tokenFromCookie(request.headers.cookie)));
    if (!user) throw apiError(401, "UNAUTHORIZED");
    if (user.role !== "admin") throw apiError(403, "FORBIDDEN");
    request.user = user;
    return true;
  }
}
