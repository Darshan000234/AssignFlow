import { randomUUID } from "node:crypto";

import bcrypt from "bcrypt";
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
  submissionState,
} from "../../src/modules/assignments/assignment.service.js";

const origin = "http://127.0.0.1:5173";

const ids = [];

const password = "SubmissionTest-123";

let hash;
let prof;
let other;
let a;
let b;
let c;
let guest;
let shared;
let onlyA;
let onlyB;
let overdue;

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

async function group(name, users) {
  return prisma.studyGroup.create({
    data: {
      name,

      creatorId: users[0].id,

      memberships: {
        create: users.map((user) => ({
          studentId: user.id,
        })),
      },
    },
  });
}

async function task(
  title,
  target,
  confirmed,
  past = false
) {
  const row = await prisma.assignment.create({
    data: {
      title,

      professorId: prof.id,

      description: "Fixture",

      oneDriveUrl: "https://1drv.ms/f/test",

      dueAt: new Date(
        Date.now() + (past ? -86400000 : 86400000)
      ),

      audience: target ? "GROUPS" : "ALL",

      targets: {
        create: target
          ? [{ groupId: target.id }]
          : [],
      },

      confirmations: {
        create: confirmed.map((user) => ({
          studentId: user.id,
        })),
      },
    },
  });

  return row.id;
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

  a = await account();
  b = await account();
  c = await account();
  guest = await account();

  const alpha = await group(
    "Alpha",
    [a, b]
  );

  const beta = await group(
    "Beta",
    [c]
  );

  await prisma.invitation.create({
    data: {
      studentId: guest.id,
      groupId: alpha.id,
    },
  });

  shared = await task(
    "Everyone",
    null,
    [a, b]
  );

  onlyA = await task(
    "Alpha only",
    alpha,
    [a]
  );

  onlyB = await task(
    "Beta only",
    beta,
    []
  );

  overdue = await task(
    "Past",
    beta,
    [],
    true
  );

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

const confirm = (
  user,
  id,
  body = { confirmed: true }
) =>
  user.agent
    .put(`/api/assignments/${id}/confirmation`)
    .set("Origin", origin)
    .send(body);

const report = (user, id) =>
  user.agent.get(
    `/api/admin/assignments/${id}/report`
  );

const progress = (user) =>
  user.agent.get("/api/groups/me/progress");

it("requires an explicit personal confirmation", async () => {
  await confirm(
    b,
    onlyA,
    {}
  ).expect(400);

  await confirm(
    b,
    onlyA,
    { confirmed: false }
  ).expect(400);

  await confirm(
    b,
    onlyA,
    {
      confirmed: true,
      studentId: a.id,
    }
  ).expect(400);

  await confirm(
    b,
    "invalid"
  ).expect(400);
});

it("rejects unauthorized confirmation and reporting", async () => {
  await confirm(prof, shared)
    .expect(403);

  await confirm(c, onlyA)
    .expect(404);

  await confirm(guest, onlyA)
    .expect(404);

  await report(a, shared)
    .expect(403);

  await report(other, shared)
    .expect(404);

  await progress(prof)
    .expect(403);

  await request(app)
    .get("/api/groups/me/progress")
    .expect(401);
});

it("stores one timestamp across concurrent requests and retries", async () => {
  const results = await Promise.all([
    confirm(c, onlyB),
    confirm(c, onlyB),
  ]);

  expect(
    results.map((result) => result.status).sort()
  ).toEqual([200, 201]);

  expect(results[0].body)
    .toEqual(results[1].body);

  const retry = await confirm(
    c,
    onlyB
  ).expect(200);

  expect(retry.body)
    .toEqual(results[0].body);

  const count = await prisma.confirmation.count({
    where: {
      assignmentId: onlyB,
      studentId: c.id,
    },
  });

  expect(count).toBe(1);
});

it("shows only the current student's confirmation", async () => {
  const detail = await a.agent
    .get(`/api/assignments/${onlyA}`)
    .expect(200);

  expect(
    detail.body.assignment.mySubmission.status
  ).toBe("CONFIRMED");

  const list = await b.agent
    .get("/api/assignments")
    .expect(200);

  const item = list.body.assignments.find(
    (task) => task.id === onlyA
  );

  expect(item.mySubmission).toEqual({
    status: "PENDING",
    confirmedAt: null,
  });

  expect(item).not.toHaveProperty(
    "confirmations"
  );
});

it("includes ungrouped students without inventing a group", async () => {
  const { body } = await report(
    prof,
    shared
  ).expect(200);

  const data = body.report;

  expect(data.summary).toMatchObject({
    totalStudents: 4,
    confirmedStudents: 2,
    pendingStudents: 2,
    totalGroups: 2,
    completeGroups: 1,
    studentPercent: 50,
    groupPercent: 50,
  });

  expect(
    data.ungrouped.map((user) => user.id)
  ).toEqual([guest.id]);

  await progress(guest).expect(200, {
    progress: null,
  });
});

it("only counts targeted groups and identifies the missing student", async () => {
  const { body } = await report(
    prof,
    onlyA
  ).expect(200);

  const data = body.report;

  expect(data.summary).toMatchObject({
    totalStudents: 2,
    confirmedStudents: 1,
    totalGroups: 1,
    reportedGroups: 1,
    completeGroups: 0,
    groupPercent: 0,
  });

  expect(data.groups[0]).toMatchObject({
    status: "PARTIAL",
    percent: 50,
  });

  const pendingStudent =
    data.groups[0].students.find(
      (user) => user.id === b.id
    );

  expect(pendingStudent.status)
    .toBe("PENDING");

  expect(data.ungrouped).toEqual([]);
});

it("counts only work visible to Alpha", async () => {
  const { body } = await progress(a)
    .expect(200);

  expect(body.progress).toMatchObject({
    memberCount: 2,
    totalAssignments: 2,
    completeAssignments: 1,
    reportedAssignments: 2,
    percent: 50,
  });

  expect(
    body.progress.assignments
      .map((task) => task.id)
      .sort()
  ).toEqual(
    [shared, onlyA].sort()
  );
});

it("keeps late confirmations in the completion count", async () => {
  const before = await report(
    prof,
    overdue
  ).expect(200);

  expect(
    before.body.report.summary.overdueStudents
  ).toBe(1);

  const result = await confirm(
    c,
    overdue
  ).expect(201);

  expect(
    result.body.confirmation.status
  ).toBe("LATE");

  const after = await report(
    prof,
    overdue
  ).expect(200);

  expect(
    after.body.report.summary
  ).toMatchObject({
    lateStudents: 1,
    confirmedStudents: 1,
    overdueStudents: 0,
    completeGroups: 1,
  });
});

it("treats a confirmation at exactly the deadline as on time", () => {
  const time = new Date();

  expect(
    submissionState(time, time).status
  ).toBe("CONFIRMED");
});