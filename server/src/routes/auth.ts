import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { currentUser, requireAuth, signToken } from "../auth.js";
import type { Db } from "../db/index.js";
import { users, type User } from "../db/schema.js";
import { HttpError } from "../errors.js";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email });

export function authRouter(db: Db, jwtSecret: string): Router {
  const router = Router();

  router.post("/register", async (req, res) => {
    const input = registerSchema.parse(req.body);
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
    if (existing.length > 0) throw new HttpError(409, "An account with this email already exists");

    const passwordHash = await bcrypt.hash(input.password, 10);
    const [user] = await db
      .insert(users)
      .values({ name: input.name, email: input.email, passwordHash })
      .returning();
    res.status(201).json({ token: signToken(user, jwtSecret), user: publicUser(user) });
  });

  router.post("/login", async (req, res) => {
    const input = loginSchema.parse(req.body);
    const [user] = await db.select().from(users).where(eq(users.email, input.email));
    const ok = user && (await bcrypt.compare(input.password, user.passwordHash));
    if (!ok) throw new HttpError(401, "Invalid email or password");
    res.json({ token: signToken(user, jwtSecret), user: publicUser(user) });
  });

  router.get("/me", requireAuth(jwtSecret), async (req, res) => {
    const [user] = await db.select().from(users).where(eq(users.id, currentUser(req).id));
    if (!user) throw new HttpError(401, "Account no longer exists");
    res.json({ user: publicUser(user) });
  });

  return router;
}
