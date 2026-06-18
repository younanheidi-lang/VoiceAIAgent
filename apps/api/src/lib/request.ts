import type { Request } from "express";

export function requiredParam(request: Request, name = "id") {
  const value = request.params[name];
  const normalized = Array.isArray(value) ? value[0] : value;

  if (!normalized) {
    throw Object.assign(new Error(`Missing route parameter: ${name}`), { status: 400 });
  }

  return normalized;
}
