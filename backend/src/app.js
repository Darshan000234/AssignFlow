import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";

import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

import authRoutes from "./modules/auth/auth.routes.js";
import courseRoutes from "./modules/courses/course.routes.js";
import groupRoutes from "./modules/groups/group.routes.js";
import assignmentRoutes from "./modules/assignments/assignment.routes.js";

import {
  checkOrigin,
} from "./middleware/auth.js";

import {
  errorHandler,
  notFound,
} from "./middleware/errorHandler.js";

const app = express();

// Trust the first proxy hop in production (Render/Vercel) so req.ip is accurate.
if (env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(helmet());

app.use(express.json({
  limit: "100kb",
}));

app.use(cookieParser());

app.use("/api", checkOrigin);

app.use("/api/auth", authRoutes);

app.use("/api", courseRoutes);

app.use("/api", groupRoutes);

app.use("/api", assignmentRoutes);

app.get("/api/health", async (req, res) => {
  res.set("Cache-Control", "no-store");

  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      api: "up",
      database: "up",
    });

  } catch (error) {
    console.error(
      "Database check failed",
      error.code ?? error.name
    );

    res.status(503).json({
      api: "up",
      database: "down",
    });
  }
});

app.use(notFound);

app.use(errorHandler);

export default app;