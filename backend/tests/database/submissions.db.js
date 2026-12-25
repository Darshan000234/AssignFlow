import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import request from "supertest";
import { beforeAll, afterAll, expect, it } from "vitest";
import app from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";
import { submissionState } from "../../src/modules/assignments/assignment.service.js";

const origin = "http://127.0.0.1:5173";
const password = "SubmissionTest-123";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function token(length) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const userIds = [];
const courseIds = [];

let hash;
let prof;
let other;
let a;
let b;
let c;
let guest;
let lateJoiner;
let courseId;
let alpha;
let beta;
let shared;
let soloAlpha;
let groupAlpha;
let groupBoth;
let groupOverdue;

async function account(name, role = "STUDENT") {
  const email = `${randomUUID()}@example.com`;
  const { id } = await prisma.user.create({
    data: { name, email, passwordHash: hash, role },
  });
  userIds.push(id);

  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({ email, password })
    .expect(200);

  return { id, name, agent };
}

async function createGroup(targetCourseId, name, members) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.studyGroup.create({
      data: {
        courseId: targetCourseId,
        name,
        creatorId: members[0].id,
      },
    });

    await tx.membership.createMany({
      data: members.map((member) => ({
        courseId: targetCourseId,
        groupId: created.id,
        studentId: member.id,
        ...(member.joinedAt ? { joinedAt: member.joinedAt } : {}),
      })),
    });

    return created;
  });
}

async function createTask({
  title,
  targetGroups = [],
  submissionType = "INDIVIDUAL",
  confirmed = [],
  past = false,
}) {
  const row = await prisma.assignment.create({
    data: {
      courseId,
      professorId: prof.id,
      title,
      description: "Fixture",
      oneDriveUrl: "https://1drv.ms/f/test",
      dueAt: new Date(Date.now() + (past ? -86_400_000 : 86_400_000)),
      audience: targetGroups.length ? "GROUPS" : "ALL",
      submissionType,
      targets: {
        create: targetGroups.map((g) => ({ groupId: g.id })),
      },
      confirmations: {
        create: confirmed.map((user) => ({ studentId: user.id })),
      },
    },
  });

  return row.id;
}

beforeAll(async () => {
  const [row] = await prisma.$queryRaw`SELECT current_database() AS name`;
  if (process.env.NODE_ENV !== "test" || row.name !== "assignflow_test") {
    throw new Error("Wrong test database");
  }

  hash = await bcrypt.hash(password, 4);

  prof = await account("Prof A", "ADMIN");
  other = await account("Prof B", "ADMIN");

  a = await account("Asha");
  b = await account("Ravi");
  c = await account("Meera");
  guest = await account("Kabir");
  lateJoiner = await account("Neha");

  const course = await prisma.course.create({
    data: {
      code: `S${token(7)}`,
      title: "Submissions Course",
      joinCode: `Q${token(7)}`,
      professorId: prof.id,
    },
  });
  courseId = course.id;
  courseIds.push(courseId);

  await prisma.enrollment.createMany({
    data: [a, b, c, guest, lateJoiner].map((u) => ({
      courseId,
      studentId: u.id,
    })),
  });

  const twoDaysAgo = new Date(Date.now() - 172_800_000);
  alpha = await createGroup(courseId, "Alpha", [
    { id: a.id, joinedAt: twoDaysAgo },
    { id: b.id, joinedAt: twoDaysAgo },
  ]);
  beta = await createGroup(courseId, "Beta", [
    { id: c.id, joinedAt: twoDaysAgo },
  ]);

  await prisma.invitation.create({
    data: { studentId: guest.id, groupId: alpha.id },
  });

  shared = await createTask({ title: "Everyone", confirmed: [a, b] });
  soloAlpha = await createTask({
    title: "Alpha Individual",
    targetGroups: [alpha],
    confirmed: [a],
  });
  groupAlpha = await createTask({
    title: "Alpha Group",
    targetGroups: [alpha],
    submissionType: "GROUP",
  });
  groupBoth = await createTask({
    title: "Both Groups",
    targetGroups: [alpha, beta],
    submissionType: "GROUP",
  });
  groupOverdue = await createTask({
    title: "Overdue Group",
    targetGroups: [beta],
    submissionType: "GROUP",
    past: true,
  });
}, 15000);

afterAll(async () => {
  try {
    if (courseIds.length) {
      await prisma.$transaction([
        prisma.groupAcknowledgment.deleteMany({
          where: { assignment: { courseId: { in: courseIds } } },
        }),
        prisma.assignment.deleteMany({
          where: { courseId: { in: courseIds } },
        }),
        prisma.studyGroup.deleteMany({
          where: { courseId: { in: courseIds } },
        }),
        prisma.enrollment.deleteMany({
          where: { courseId: { in: courseIds } },
        }),
        prisma.course.deleteMany({ where: { id: { in: courseIds } } }),
      ]);
    }
    if (userIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } finally {
    await prisma.$disconnect();
  }
});

const confirm = (user, id, body = { confirmed: true }) =>
  user.agent
    .put(`/api/assignments/${id}/confirmation`)
    .set("Origin", origin)
    .send(body);

const remove = (user, id) =>
  user.agent.delete(`/api/admin/assignments/${id}`).set("Origin", origin);

const report = (user, id) =>
  user.agent.get(`/api/admin/assignments/${id}/report`);

const progress = (user, targetCourseId = courseId) =>
  user.agent.get(`/api/courses/${targetCourseId}/groups/me/progress`);

it("requires an explicit confirmation payload", async () => {
  await confirm(b, soloAlpha, {}).expect(400);
  await confirm(b, soloAlpha, { confirmed: false }).expect(400);
  await confirm(b, soloAlpha, { confirmed: true, studentId: a.id }).expect(400);
  await confirm(b, "invalid").expect(400);
});

it("rejects unauthorized confirmation, reporting, and progress requests", async () => {
  await confirm(prof, shared).expect(403);
  await confirm(c, soloAlpha).expect(404);
  await confirm(guest, soloAlpha).expect(404);
  await report(a, shared).expect(403);
  await report(other, shared).expect(404);
  await progress(prof).expect(403);
  await request(app)
    .get(`/api/courses/${courseId}/groups/me/progress`)
    .expect(401);
});

it("stores one timestamp across concurrent individual confirmations and retries", async () => {
  const results = await Promise.all([
    confirm(c, shared),
    confirm(c, shared),
  ]);

  expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
  expect(results[0].body).toEqual(results[1].body);

  const retry = await confirm(c, shared).expect(200);
  expect(retry.body).toEqual(results[0].body);
});

it("shows only the current student's individual confirmation", async () => {
  const detail = await a.agent.get(`/api/assignments/${soloAlpha}`).expect(200);
  expect(detail.body.assignment.mySubmission.status).toBe("CONFIRMED");

  const list = await b.agent.get("/api/assignments").expect(200);
  const item = list.body.assignments.find((t) => t.id === soloAlpha);
  expect(item.mySubmission.status).toBe("PENDING");
  expect(item.mySubmission.confirmedAt).toBeNull();
  expect(item).not.toHaveProperty("confirmations");
});

it("rejects non-leader acknowledgment on GROUP assignments with 403 LEADER_ONLY", async () => {
  const denied = await confirm(b, groupAlpha).expect(403);
  expect(denied.body.error.code).toBe("LEADER_ONLY");
  expect(denied.body.error.message).toContain(a.name);

  expect(
    await prisma.groupAcknowledgment.count({
      where: { assignmentId: groupAlpha },
    })
  ).toBe(0);
  expect(
    await prisma.confirmation.count({ where: { assignmentId: groupAlpha } })
  ).toBe(0);
});

it("acknowledges atomically as leader, reflects across members, stays isolated, and tracks late joiners", async () => {
  // Concurrent duplicate leader calls remain idempotent.
  const results = await Promise.all([
    confirm(a, groupBoth),
    confirm(a, groupBoth),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
  expect(results[0].body.confirmation.confirmedAt).toBe(
    results[1].body.confirmation.confirmedAt
  );
  expect(results[0].body.confirmation).toMatchObject({
    status: "ACKNOWLEDGED",
    acknowledgedBy: { id: a.id, name: a.name },
  });

  // Zero fake individual Confirmation rows created.
  expect(
    await prisma.confirmation.count({ where: { assignmentId: groupBoth } })
  ).toBe(0);

  // Member b sees ACKNOWLEDGED immediately (joined before ack).
  const bView = await b.agent.get(`/api/assignments/${groupBoth}`).expect(200);
  expect(bView.body.assignment.mySubmission).toMatchObject({
    status: "ACKNOWLEDGED",
    isAcknowledged: true,
    acknowledgedBy: { id: a.id, name: a.name },
    joinedAfterAcknowledgment: false,
  });
  expect(bView.body.assignment.myGroup.isLeader).toBe(false);

  // Unrelated group Beta remains PENDING.
  const cView = await c.agent.get(`/api/assignments/${groupBoth}`).expect(200);
  expect(cView.body.assignment.mySubmission.status).toBe("PENDING");

  // Unrelated assignment groupAlpha remains PENDING.
  const otherTask = await b.agent
    .get(`/api/assignments/${groupAlpha}`)
    .expect(200);
  expect(otherTask.body.assignment.mySubmission.status).toBe("PENDING");

  // Add a late joiner AFTER the acknowledgment timestamp.
  await prisma.membership.create({
    data: {
      courseId,
      groupId: alpha.id,
      studentId: lateJoiner.id,
      joinedAt: new Date(Date.now() + 5_000),
    },
  });

  const lateView = await lateJoiner.agent
    .get(`/api/assignments/${groupBoth}`)
    .expect(200);
  expect(lateView.body.assignment.mySubmission).toMatchObject({
    status: "ACKNOWLEDGED",
    isAcknowledged: true,
    acknowledgedBy: { id: a.id, name: a.name },
    joinedAfterAcknowledgment: true,
  });

  // Professor report accurately surfaces acknowledgedBy & lateJoiner flag.
  const rep = await report(prof, groupBoth).expect(200);
  const alphaGroup = rep.body.report.groups.find((g) => g.id === alpha.id);
  expect(alphaGroup.acknowledgmentStatus).toBe("ACKNOWLEDGED");
  expect(alphaGroup.acknowledgedBy.id).toBe(a.id);
  expect(
    alphaGroup.students.find((s) => s.id === lateJoiner.id)
      .joinedAfterAcknowledgment
  ).toBe(true);
  expect(
    alphaGroup.students.find((s) => s.id === b.id).joinedAfterAcknowledgment
  ).toBe(false);
});

it("records late GROUP acknowledgments as LATE and counts them complete", async () => {
  const res = await confirm(c, groupOverdue).expect(201);
  expect(res.body.confirmation.status).toBe("LATE");

  const rep = await report(prof, groupOverdue).expect(200);
  expect(rep.body.report.summary).toMatchObject({
    lateStudents: 1,
    confirmedStudents: 1,
    overdueStudents: 0,
    completeGroups: 1,
  });
});

it("prevents silent deletion during concurrent DELETE vs individual confirmation", async () => {
  for (let i = 0; i < 5; i += 1) {
    const taskId = await createTask({ title: `Race Ind ${i}` });
    const [delRes, subRes] = await Promise.all([
      remove(prof, taskId),
      confirm(guest, taskId),
    ]);

    const pair = [delRes.status, subRes.status];
    expect([
      [204, 404],
      [409, 201],
    ]).toContainEqual(pair);

    const taskCount = await prisma.assignment.count({ where: { id: taskId } });
    const confCount = await prisma.confirmation.count({
      where: { assignmentId: taskId },
    });

    if (delRes.status === 204) {
      expect(taskCount).toBe(0);
      expect(confCount).toBe(0);
    } else {
      expect(delRes.body.error.code).toBe("ASSIGNMENT_HAS_ACTIVITY");
      expect(taskCount).toBe(1);
      expect(confCount).toBe(1);
    }
  }
});

it("prevents silent deletion during concurrent DELETE vs group leader acknowledgment", async () => {
  for (let i = 0; i < 5; i += 1) {
    const taskId = await createTask({
      title: `Race Group ${i}`,
      targetGroups: [beta],
      submissionType: "GROUP",
    });

    const [delRes, ackRes] = await Promise.all([
      remove(prof, taskId),
      confirm(c, taskId),
    ]);

    const pair = [delRes.status, ackRes.status];
    expect([
      [204, 404],
      [409, 201],
    ]).toContainEqual(pair);

    const taskCount = await prisma.assignment.count({ where: { id: taskId } });
    const ackCount = await prisma.groupAcknowledgment.count({
      where: { assignmentId: taskId },
    });

    if (delRes.status === 204) {
      expect(taskCount).toBe(0);
      expect(ackCount).toBe(0);
    } else {
      expect(delRes.body.error.code).toBe("ASSIGNMENT_HAS_ACTIVITY");
      expect(taskCount).toBe(1);
      expect(ackCount).toBe(1);
    }
  }
});

it("returns null progress for ungrouped students and accurate per-course group progress", async () => {
  await progress(guest).expect(200, { progress: null });

  const { body } = await progress(a).expect(200);
  expect(body.progress.group.id).toBe(alpha.id);
  expect(body.progress.group.isLeader).toBe(true);
  expect(
    body.progress.assignments.some((t) => t.id === groupBoth && t.isAcknowledged)
  ).toBe(true);
});

it("treats a confirmation at exactly the deadline as on time", () => {
  const time = new Date();
  expect(submissionState(time, time).status).toBe("CONFIRMED");
});