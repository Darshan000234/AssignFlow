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

const password = "AssignmentTest-123";

const ids = [];

let hash;
let prof;
let other;
let alpha;
let beta;
let guest;
let groupA;
let groupB;

async function account(role = "STUDENT") {
  const email = `${randomUUID()}@example.com`;

  const { id } = await prisma.user.create({
    data: {
      name: "Fixture",
      email,
      passwordHash: hash,
      role,
    },
  });

  ids.push(id);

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
    id,
    agent,
  };
}

async function group(user, name) {
  const res = await user.agent
    .post("/api/groups")
    .set("Origin", origin)
    .send({
      name,
    })
    .expect(201);

  return res.body.group.id;
}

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

  hash = await bcrypt.hash(password, 4);

  prof = await account("ADMIN");
  other = await account("ADMIN");

  alpha = await account();
  beta = await account();
  guest = await account();

  groupA = await group(alpha, "Alpha");
  groupB = await group(beta, "Beta");

  // A pending invitation must not grant assignment access.
  await alpha.agent
    .post(`/api/groups/${groupA}/invitations`)
    .set("Origin", origin)
    .send({
      studentId: guest.id,
    })
    .expect(201);

}, 15000);

afterAll(async () => {
  try {
    if (ids.length) {
      await prisma.$transaction([
        prisma.assignment.deleteMany({
          where: {
            professorId: {
              in: ids,
            },
          },
        }),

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

const base = {
  title: "Database design",

  description: "Submit an ER diagram",

  dueAt: new Date(
    Date.now() + 86400000
  ).toISOString(),

  oneDriveUrl: "https://1drv.ms/f/example-test",

  audience: "ALL",
};

const create = (user, changes = {}) =>
  user.agent
    .post("/api/admin/assignments")
    .set("Origin", origin)
    .send({
      ...base,
      ...changes,
    });

const edit = (user, id, changes) =>
  user.agent
    .patch(`/api/admin/assignments/${id}`)
    .set("Origin", origin)
    .send(changes);

const detail = (user, id) =>
  user.agent.get(`/api/assignments/${id}`);

it("requires authentication and restricts professor actions", async () => {
  await request(app)
    .get("/api/assignments")
    .expect(401);

  await create(alpha).expect(403);

  await edit(
    beta,
    randomUUID(),
    { title: "Other title" }
  ).expect(403);

  await guest.agent
    .get("/api/admin/groups")
    .expect(403);

  const { body } = await prof.agent
    .get("/api/admin/groups")
    .expect(200);

  expect(
    body.groups.find(
      (group) => group.id === groupA
    )._count.memberships
  ).toBe(1);
});

it("shows ALL assignments to ungrouped students", async () => {
  const { body } = await create(prof)
    .expect(201);

  const task = body.assignment;

  expect(task.targets).toEqual([]);

  expect(task.professorId).toBe(prof.id);

  await detail(
    guest,
    task.id
  ).expect(200);

  const list = await guest.agent
    .get("/api/assignments")
    .expect(200);

  expect(
    list.body.assignments.some(
      (assignment) => assignment.id === task.id
    )
  ).toBe(true);
});

it("protects the list and the OneDrive link for targeted work", async () => {
  const { body } = await create(prof, {
    audience: "GROUPS",
    groupIds: [groupA],
  }).expect(201);

  const id = body.assignment.id;

  const allowed = await detail(
    alpha,
    id
  ).expect(200);

  expect(
    allowed.body.assignment.oneDriveUrl
  ).toBe(base.oneDriveUrl);

  expect(
    allowed.body.assignment
  ).not.toHaveProperty("targets");

  for (const user of [beta, guest, other]) {
    await detail(user, id).expect(404);

    const list = await user.agent
      .get("/api/assignments")
      .expect(200);

    expect(
      list.body.assignments.some(
        (assignment) => assignment.id === id
      )
    ).toBe(false);
  }
});

it("targets multiple groups in one assignment", async () => {
  const { body } = await create(prof, {
    audience: "GROUPS",
    groupIds: [groupA, groupB],
  }).expect(201);

  expect(
    body.assignment.targets
  ).toHaveLength(2);

  await detail(
    alpha,
    body.assignment.id
  ).expect(200);

  await detail(
    beta,
    body.assignment.id
  ).expect(200);

  await detail(
    guest,
    body.assignment.id
  ).expect(404);
});

it("rejects malformed audience selections and owner spoofing", async () => {
  await create(prof, {
    groupIds: [groupA],
  }).expect(400);

  await create(prof, {
    audience: "GROUPS",
  }).expect(400);

  await create(prof, {
    audience: "GROUPS",
    groupIds: [groupA, groupA],
  }).expect(400);

  await create(prof, {
    professorId: other.id,
  }).expect(400);

  await detail(alpha, "invalid")
    .expect(400);
});

it("rolls back the assignment if any target is missing", async () => {
  const title = randomUUID();

  await create(prof, {
    title,
    audience: "GROUPS",
    groupIds: [
      groupA,
      randomUUID(),
    ],
  }).expect(400);

  const count = await prisma.assignment.count({
    where: {
      title,
    },
  });

  expect(count).toBe(0);
});

it("rejects invalid deadlines, blank titles and misleading links", async () => {
  await create(prof, {
    dueAt: "2020-01-01T00:00:00Z",
  }).expect(400);

  await create(prof, {
    dueAt: "2030-02-30T10:00:00Z",
  }).expect(400);

  await create(prof, {
    title: "   ",
  }).expect(400);

  const invalidLinks = [
    "http://1drv.ms/f/test",
    "https://onedrive.live.com.example.org/f/test",
    "https://user@1drv.ms/f/test",
    "https://onedrive.live.com/",
  ];

  for (const oneDriveUrl of invalidLinks) {
    await create(prof, {
      oneDriveUrl,
    }).expect(400);
  }
});

it("allows only the owning professor to patch editable fields", async () => {
  const { body } = await create(prof)
    .expect(201);

  const id = body.assignment.id;

  await edit(
    other,
    id,
    { title: "Wrong owner" }
  ).expect(404);

  await edit(
    prof,
    id,
    {}
  ).expect(400);

  await edit(
    prof,
    id,
    { audience: "GROUPS" }
  ).expect(400);

  await edit(
    prof,
    id,
    { groupIds: [groupA] }
  ).expect(400);

  const changes = {
    title: "Revised title",

    description: "Updated instructions",

    dueAt: new Date(
      Date.now() + 172800000
    ).toISOString(),

    oneDriveUrl:
      "https://college-my.sharepoint.com/:f:/s/demo",
  };

  await edit(
    prof,
    id,
    changes
  ).expect(200);

  const updated = await detail(
    guest,
    id
  ).expect(200);

  expect(
    updated.body.assignment
  ).toMatchObject(changes);
});

it("grants access to existing work only after accepting an invitation", async () => {
  const newcomer = await account();

  const { body } = await create(prof, {
    audience: "GROUPS",
    groupIds: [groupA],
  }).expect(201);

  const invite = await alpha.agent
    .post(`/api/groups/${groupA}/invitations`)
    .set("Origin", origin)
    .send({
      studentId: newcomer.id,
    })
    .expect(201);

  // Pending invitations provide no assignment access.
  await detail(
    newcomer,
    body.assignment.id
  ).expect(404);

  await newcomer.agent
    .patch(
      `/api/invitations/${invite.body.invitation.id}`
    )
    .set("Origin", origin)
    .send({
      action: "ACCEPT",
    })
    .expect(200);

  // Existing targeted assignments become visible after joining.
  await detail(
    newcomer,
    body.assignment.id
  ).expect(200);
});