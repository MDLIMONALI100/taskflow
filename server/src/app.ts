import cors from "cors";
import express from "express";
import helmet from "helmet";
import { requireAuth } from "./auth.js";
import type { Db } from "./db/index.js";
import { errorHandler, HttpError } from "./errors.js";
import { authRouter } from "./routes/auth.js";
import { boardsRouter } from "./routes/boards.js";

export interface AppOptions {
  db: Db;
  jwtSecret: string;
  corsOrigin?: string;
}

export function createApp({ db, jwtSecret, corsOrigin }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: corsOrigin ?? true }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRouter(db, jwtSecret));
  app.use("/api", requireAuth(jwtSecret), boardsRouter(db));

  app.use((_req, _res, next) => next(new HttpError(404, "Route not found")));
  app.use(errorHandler);
  return app;
}
