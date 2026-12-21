import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "./config/prisma.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

const app = express();
app.use(helmet());
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/api/health", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ api: "up", database: "up" });
  } catch (error) {
    console.error("Database check failed", error.code ?? error.name);
    res.status(503).json({ api: "up", database: "down" });
  }
});

app.use(notFound);
app.use(errorHandler);

export default app;
