import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";

vi.mock("../src/config/prisma.js", () => ({
  prisma: { $queryRaw: vi.fn() },
}));

describe("API setup", () => {
  it("reports a successful database check", async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ value: 1 }]);
    const response = await request(app).get("/api/health").expect(200);
    expect(response.body).toEqual({ api: "up", database: "up" });
  });

  it("reports 503 without leaking a database error", async () => {
    prisma.$queryRaw.mockRejectedValueOnce(new Error("private database details"));
    const response = await request(app).get("/api/health").expect(503);
    expect(response.body).toEqual({ api: "up", database: "down" });
  });

  it("returns a JSON 404 for unknown routes", async () => {
    const response = await request(app).get("/api/missing").expect(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("handles malformed request bodies", async () => {
    const response = await request(app).post("/api/missing").type("json").send("{").expect(400);
    expect(response.body.error.code).toBe("BAD_JSON");
  });
});
