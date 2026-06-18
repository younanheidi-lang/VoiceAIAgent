import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export function notFoundHandler(request: Request, response: Response) {
  response.status(404).json({
    message: `Route ${request.method} ${request.path} was not found.`
  });
}

export function errorHandler(error: unknown, _request: Request, response: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    return response.status(422).json({
      message: "Validation failed.",
      issues: error.flatten()
    });
  }

  if (error instanceof Error) {
    const status = "status" in error && typeof error.status === "number" ? error.status : 500;
    return response.status(status).json({
      message: status === 500 ? "Internal server error." : error.message
    });
  }

  return response.status(500).json({ message: "Internal server error." });
}
