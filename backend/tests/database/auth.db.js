import { randomUUID } from "node:crypto";

import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";

import {
  beforeAll,
  afterAll,
  it,
  expect,
} from "vitest";

import app from "../../src/app.js";

import {
  prisma,
} from "../../src/config/prisma.js";

import {
  requireAuth,
  authorize,
} from "../../src/middleware/auth.js";

import {
  errorHandler,
} from "../../src/middleware/errorHandler.js";

const origin = "http://127.0.0.1:5173";

const account = {
  name: "Test Student",
  email: `${randomUUID()}@example.com`,
  password: "OnlyForTests-123",
};

const { email, password } = account;

const post = (path) =>
  request(app)
    .post("/api/auth/" + path)
    .set("Origin", origin);

let safe = false;

beforeAll(async () => {
  const [row] = await prisma.$queryRaw`
    SELECT current_database() AS name
  `;

  if (
    process.env.NODE_ENV !== "test" ||
    row.name !== "assignflow_test"
  ) {
    throw new Error("Wrong test database");
  }

  safe = true;
});

afterAll(async () => {
  try {
    if (safe) {
      await prisma.user.deleteMany({
        where: {
          email,
        },
      });
    }

  } finally {
    await prisma.$disconnect();
  }
});

it("rejects a client-supplied role and invalid passwords", async () => {
  await post("register")
    .send({
      ...account,
      role: "ADMIN",
    })
    .expect(400);

  await post("register")
    .send({
      ...account,
      password: "short",
    })
    .expect(400);

  await post("register")
    .send({
      ...account,
      password: "अ".repeat(25),
    })
    .expect(400);
});

it("blocks missing and untrusted origins", async () => {
  await request(app)
    .post("/api/auth/logout")
    .expect(403);

  await request(app)
    .post("/api/auth/logout")
    .set("Origin", "https://other.example")
    .expect(403);
});

it("rejects missing or invalid cookies", async () => {
  await request(app)
    .get("/api/auth/me")
    .expect(401);

  await request(app)
    .get("/api/auth/me")
    .set("Cookie", "assignflow_session=invalid")
    .expect(401);
});

it("supports a full session and checks the current role", async () => {
  const created = await post("register")
    .send({
      ...account,
      email: email.toUpperCase(),
    })
    .expect(201);

  expect(created.body.user).toMatchObject({
    email,
    role: "STUDENT",
  });

  expect(created.body.user)
    .not.toHaveProperty("passwordHash");

  await post("register")
    .send(account)
    .expect(409);

  await post("login")
    .send({
      email,
      password: "wrong-password",
    })
    .expect(401);

  const agent = request.agent(app);

  const login = await agent
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({
      email,
      password,
    })
    .expect(200);

  const cookie = login.headers["set-cookie"][0];

  expect(cookie).toContain("HttpOnly");

  expect(login.body).toEqual(created.body);

  await agent
    .get("/api/auth/me")
    .expect(200, created.body);

  // Test the authorization middleware without adding
  // a temporary administrator endpoint to the application.
  const probe = express();

  probe.use(cookieParser());

  probe.get(
    "/api/admin",
    requireAuth,
    authorize("ADMIN"),
    (req, res) => res.sendStatus(204)
  );

  probe.use(errorHandler);

  const adminRequest = () =>
    request(probe)
      .get("/api/admin")
      .set("Cookie", cookie.split(";")[0]);

  await adminRequest().expect(403);

  await prisma.user.update({
    where: {
      email,
    },

    data: {
      role: "ADMIN",
    },
  });

  await adminRequest().expect(204);

  await agent
    .post("/api/auth/logout")
    .set("Origin", origin)
    .expect(204);

  await agent
    .get("/api/auth/me")
    .expect(401);

}, 15000);