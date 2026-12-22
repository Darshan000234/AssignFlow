import { randomUUID } from "node:crypto";

import bcrypt from "bcrypt";
import request from "supertest";

import {
  beforeAll,
  afterAll,
  expect,
  it,
} from "vitest";

import app from "../../src/app.js";

import {
  prisma,
} from "../../src/config/prisma.js";

const origin = "http://127.0.0.1:5173";

const password = "GroupTest-12345";

const ids = [];

let hash;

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

  // Lower bcrypt cost is restricted to test fixtures.
  hash = await bcrypt.hash(password, 4);
});

afterAll(async () => {
  try {
    if (ids.length) {
      await prisma.$transaction([
        prisma.studyGroup.deleteMany({
          where: {
            creatorId: {
              in: ids,
            },
          },
        }),

        prisma.user.deleteMany({
          where: {
            id: {
              in: ids,
            },
          },
        }),
      ]);
    }

  } finally {
    await prisma.$disconnect();
  }
});

async function account(role = "STUDENT") {
  const email = `${randomUUID()}@example.com`;

  const user = await prisma.user.create({
    data: {
      name: "Fixture",
      email,
      role,
      passwordHash: hash,
    },
  });

  ids.push(user.id);

  const agent = request.agent(app);

  await agent
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({
      email,
      password,
    })
    .expect(200);

  return {
    agent,
    id: user.id,
    email,
  };
}

const create = (user) =>
  user.agent
    .post("/api/groups")
    .set("Origin", origin)
    .send({
      name: "Alpha",
    });

const invite = (user, groupId, body) =>
  user.agent
    .post(`/api/groups/${groupId}/invitations`)
    .set("Origin", origin)
    .send(body);

const reply = (
  user,
  invitationId,
  action = "ACCEPT"
) =>
  user.agent
    .patch(`/api/invitations/${invitationId}`)
    .set("Origin", origin)
    .send({ action });

async function owner() {
  const user = await account();

  const result = await create(user)
    .expect(201);

  return {
    ...user,
    groupId: result.body.group.id,
  };
}

it("requires a student session", async () => {
  await request(app)
    .get("/api/groups/me")
    .expect(401);

  const admin = await account("ADMIN");

  await create(admin).expect(403);

  await admin.agent
    .get("/api/invitations")
    .expect(403);
});

it("creates one group and includes the owner in the roster", async () => {
  const user = await account();

  await user.agent
    .get("/api/groups/me")
    .expect(200, {
      group: null,
    });

  const results = await Promise.all([
    create(user),
    create(user),
  ]);

  expect(
    results.map((result) => result.status).sort()
  ).toEqual([201, 409]);

  const { body } = await user.agent
    .get("/api/groups/me")
    .expect(200);

  expect(body.group.isOwner).toBe(true);

  expect(body.group.members).toHaveLength(1);

  expect(body.group.members[0].id)
    .toBe(user.id);

  expect(body.group.members[0])
    .not.toHaveProperty("passwordHash");
});

it("validates the target and prevents unauthorized invitations", async () => {
  const a = await owner();

  const b = await account();

  const admin = await account("ADMIN");

  await invite(
    b,
    a.groupId,
    { email: b.email }
  ).expect(403);

  await invite(
    a,
    a.groupId,
    { email: a.email }
  ).expect(400);

  await invite(
    a,
    a.groupId,
    { studentId: admin.id }
  ).expect(404);

  await invite(
    a,
    a.groupId,
    {
      email: b.email,
      studentId: b.id,
    }
  ).expect(400);

  await invite(
    a,
    "bad-id",
    { email: b.email }
  ).expect(400);
});

it("allows only the recipient to reply and rejects stale invitations", async () => {
  const a = await owner();

  const b = await account();

  const first = await invite(
    a,
    a.groupId,
    {
      email: b.email.toUpperCase(),
    }
  ).expect(201);

  const id = first.body.invitation.id;

  // The owner cannot accept another student's invitation.
  await reply(a, id).expect(404);

  await reply(
    b,
    id,
    "DECLINE"
  ).expect(200);

  await b.agent
    .get("/api/groups/me")
    .expect(200, {
      group: null,
    });

  const second = await invite(
    a,
    a.groupId,
    {
      studentId: b.id,
    }
  ).expect(201);

  // The previous invitation is invalid after re-inviting.
  await reply(b, id).expect(404);

  await reply(
    b,
    second.body.invitation.id
  ).expect(200);

  // Repeated acceptance must fail.
  await reply(
    b,
    second.body.invitation.id
  ).expect(409);

  await invite(
    a,
    a.groupId,
    { studentId: b.id }
  ).expect(409);

  const { body } = await b.agent
    .get("/api/groups/me")
    .expect(200);

  expect(body.group.isOwner).toBe(false);

  expect(body.group.members).toHaveLength(2);
});

it("prevents duplicate pending invitations", async () => {
  const a = await owner();

  const b = await account();

  const send = () =>
    invite(a, a.groupId, {
      email: b.email,
    });

  const results = await Promise.all([
    send(),
    send(),
  ]);

  expect(
    results.map((result) => result.status).sort()
  ).toEqual([201, 409]);

  const { body } = await b.agent
    .get("/api/invitations")
    .expect(200);

  expect(body.invitations).toHaveLength(1);

  // Creating a group must cancel previous invitations.
  await create(b).expect(201);

  await b.agent
    .get("/api/invitations")
    .expect(200, {
      invitations: [],
    });
});

it("accepts only one of two competing invitations", async () => {
  const a = await owner();

  const b = await owner();

  const c = await account();

  const send = (user) =>
    invite(
      user,
      user.groupId,
      { studentId: c.id }
    ).expect(201);

  const invitations = await Promise.all([
    send(a),
    send(b),
  ]);

  const results = await Promise.all(
    invitations.map((result) =>
      reply(
        c,
        result.body.invitation.id
      )
    )
  );

  expect(
    results.map((result) => result.status).sort()
  ).toEqual([200, 409]);

  const where = {
    studentId: c.id,
  };

  const rows = await prisma.invitation.findMany({
    where,
  });

  expect(
    rows.map((row) => row.status).sort()
  ).toEqual([
    "ACCEPTED",
    "CANCELLED",
  ]);

  const member =
    await prisma.membership.findUniqueOrThrow({
      where,
    });

  expect(member.groupId).toBe(
    rows.find(
      (row) => row.status === "ACCEPTED"
    ).groupId
  );

  await c.agent
    .get("/api/invitations")
    .expect(200, {
      invitations: [],
    });

  await create(c).expect(409);
});