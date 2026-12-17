import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { HttpError } from "./errors.js";

export interface AuthUser {
  id: string;
  email: string;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

const TOKEN_TTL = "7d";

export function signToken(user: AuthUser, secret: string): string {
  return jwt.sign({ email: user.email }, secret, { subject: user.id, expiresIn: TOKEN_TTL });
}

/** Rejects requests without a valid `Authorization: Bearer <token>` header. */
export function requireAuth(secret: string): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return next(new HttpError(401, "Missing bearer token"));
    }
    try {
      const payload = jwt.verify(token, secret) as jwt.JwtPayload;
      if (!payload.sub) throw new Error("no subject");
      req.user = { id: payload.sub, email: String(payload.email) };
      next();
    } catch {
      next(new HttpError(401, "Invalid or expired token"));
    }
  };
}

/** Returns the authenticated user; only call after `requireAuth`. */
export function currentUser(req: { user?: AuthUser }): AuthUser {
  if (!req.user) throw new HttpError(401, "Not authenticated");
  return req.user;
}
