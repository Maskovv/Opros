import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from "@nestjs/common";
import type { Response } from "express";

function isApiError(data: unknown): data is { error: { code: string } } {
  if (!data || typeof data !== "object" || !("error" in data)) return false;
  const error = data.error;
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string",
  );
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const data = error instanceof HttpException ? error.getResponse() : null;
    if (isApiError(data) && status < 500) {
      response.status(status).json(data);
      return;
    }
    const code =
      status === 401
        ? "UNAUTHORIZED"
        : status === 403
          ? "FORBIDDEN"
          : status === 404
            ? "NOT_FOUND"
            : status === 413
              ? "FILE_TOO_LARGE"
              : status < 500
                ? "VALIDATION_ERROR"
                : "INTERNAL_ERROR";
    response.status(status).json({ error: { code, message: code } });
  }
}
