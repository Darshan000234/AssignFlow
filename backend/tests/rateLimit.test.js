import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/middleware/rateLimit.js";

describe("createRateLimiter", () => {
  it("allows requests within the limit, blocks bursts with 429, and resets after window", async () => {
    const app = express();
    app.post(
      "/probe",
      createRateLimiter({
        name: "probe",
        windowMs: 200,
        max: 2,
      }),
      (req, res) => res.status(200).json({ ok: true })
    );

    await request(app).post("/probe").expect(200);
    await request(app).post("/probe").expect(200);

    const blocked = await request(app).post("/probe").expect(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    await new Promise((resolve) => setTimeout(resolve, 250));
    await request(app).post("/probe").expect(200);
  });

  it("bypasses limiting when skip returns true", async () => {
    const app = express();
    app.post(
      "/probe",
      createRateLimiter({
        name: "skip-probe",
        windowMs: 1000,
        max: 1,
        skip: () => true,
      }),
      (req, res) => res.status(200).json({ ok: true })
    );

    await request(app).post("/probe").expect(200);
    await request(app).post("/probe").expect(200);
  });
});