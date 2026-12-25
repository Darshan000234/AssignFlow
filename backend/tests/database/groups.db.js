import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import request from "supertest";
import { beforeAll, afterAll, expect, it } from "vitest";
import app from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";

const origin = "http://127.0.0.1:5173";
const password = "GroupTest-12345";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function token(length) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const userIds = [];
const courseIds = [];
let hash;
let prof;
let courseA;
let courseB;

beforeAll(async () => {
  const [row] = await prisma.$queryRaw`SELECT current_database() AS name`;
  if (process.env.NODE_ENV !== "test" || row.name !== "assignflow_test") {
    throw new Error("Wrong test database");
  }

  hash = await bcrypt.hash(password, 4);
  prof = await account("ADMIN");

  const cA = await prisma.course.create({
    data: {
      code: `G${token(7)}`,
      title: "Course A",
      joinCode: `A${token(7)}`,
      professorId: prof.id,
    },
  });
  const cB = await prisma.course.create({
    data: {
      code: `H${token(7)}`,
      title: "Course B",
      joinCode: `B${token(7)}`,
      professorId: prof.id,
    },
  });

  courseA = cA.id;
  courseB = cB.id;
  courseIds.push(courseA, courseB);
}, 15000);

afterAll(async () => {
  try {
    if (courseIds.length) {
      await prisma.$transaction([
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

async function account(role = "STUDENT") {
  const email = `${randomUUID()}@example.com`;
  const user = await prisma.user.create({
    data: { name: "Fixture", email, role, passwordHash: hash },
  });
  userIds.push(user.id);

  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({ email, password })
    .expect(200);

  return { agent, id: user.id, email };
}

async function enroll(student, ...courses) {
  await prisma.enrollment.createMany({
    data: courses.map((courseId) => ({ courseId, studentId: student.id })),
    skipDuplicates: true,
  });
}

const create = (user, courseId = courseA, name = "Alpha") =>
  user.agent
    .post(`/api/courses/${courseId}/groups`)
    .set("Origin", origin)
    .send({ name });

const myGroup = (user, courseId = courseA) =>
  user.agent.get(`/api/courses/${courseId}/groups/me`);

const invite = (user, groupId, body) =>
  user.agent
    .post(`/api/groups/${groupId}/invitations`)
    .set("Origin", origin)
    .send(body);

const reply = (user, invitationId, action = "ACCEPT") =>
  user.agent
    .patch(`/api/invitations/${invitationId}`)
    .set("Origin", origin)
    .send({ action });

async function leader(courseId = courseA, name = "Alpha") {
  const user = await account();
  await enroll(user, courseId);
  const result = await create(user, courseId, name).expect(201);
  return { ...user, groupId: result.body.group.id };
}

it("requires a student session and active course enrollment", async () => {
  await request(app).get(`/api/courses/${courseA}/groups/me`).expect(401);
  await create(prof).expect(403);
  await prof.agent.get("/api/invitations").expect(403);

  const unenrolled = await account();
  await myGroup(unenrolled, courseA).expect(404);
  await create(unenrolled, courseA).expect(404);
});

it("creates one group per course concurrently and includes the leader in the roster", async () => {
  const user = await account();
  await enroll(user, courseA);

  await myGroup(user, courseA).expect(200, { group: null });

  const results = await Promise.all([
    create(user, courseA, "Alpha"),
    create(user, courseA, "Beta"),
  ]);

  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);

  const { body } = await myGroup(user, courseA).expect(200);
  expect(body.group.isLeader).toBe(true);
  expect(body.group.members).toHaveLength(1);
  expect(body.group.members[0].id).toBe(user.id);
  expect(body.group.members[0]).not.toHaveProperty("passwordHash");
});

it("allows the same student to lead or join different groups in different courses", async () => {
  const student = await account();
  const otherLeader = await leader(courseB, "Beta B");
  await enroll(student, courseA, courseB);

  const created = await create(student, courseA, "Alpha A").expect(201);
  const inv = await invite(otherLeader, otherLeader.groupId, {
    studentId: student.id,
  }).expect(201);
  await reply(student, inv.body.invitation.id).expect(200);

  const inA = await myGroup(student, courseA).expect(200);
  const inB = await myGroup(student, courseB).expect(200);

  expect(inA.body.group.id).toBe(created.body.group.id);
  expect(inA.body.group.isLeader).toBe(true);
  expect(inB.body.group.id).toBe(otherLeader.groupId);
  expect(inB.body.group.isLeader).toBe(false);
});

it("validates targets, blocks non-leaders, and enforces course enrollment", async () => {
  const a = await leader(courseA);
  const b = await account();
  await enroll(b, courseA);
  const outsider = await account();
  await enroll(outsider, courseB); // NOT in courseA

  await invite(b, a.groupId, { email: b.email }).expect(403);
  await invite(a, a.groupId, { email: a.email }).expect(400);
  await invite(a, a.groupId, { studentId: prof.id }).expect(404);
  await invite(a, a.groupId, { email: outsider.email }).expect(400);
  await invite(a, a.groupId, { email: b.email, studentId: b.id }).expect(400);
  await invite(a, "bad-id", { email: b.email }).expect(400);
});

it("allows only the recipient to reply and rejects stale invitations", async () => {
  const a = await leader(courseA);
  const b = await account();
  await enroll(b, courseA);

  const first = await invite(a, a.groupId, {
    email: b.email.toUpperCase(),
  }).expect(201);
  const id = first.body.invitation.id;

  await reply(a, id).expect(404);
  await reply(b, id, "DECLINE").expect(200);
  await myGroup(b, courseA).expect(200, { group: null });

  const second = await invite(a, a.groupId, { studentId: b.id }).expect(201);
  await reply(b, id).expect(404);
  await reply(b, second.body.invitation.id).expect(200);
  await reply(b, second.body.invitation.id).expect(409);
  await invite(a, a.groupId, { studentId: b.id }).expect(409);

  const { body } = await myGroup(b, courseA).expect(200);
  expect(body.group.isLeader).toBe(false);
  expect(body.group.members).toHaveLength(2);
});

it("cancels competing pending invitations ONLY within the same course", async () => {
  const leaderA = await leader(courseA, "A1");
  const leaderB = await leader(courseB, "B1");
  const student = await account();
  await enroll(student, courseA, courseB);

  const sendA = () => invite(leaderA, leaderA.groupId, { email: student.email });
  const results = await Promise.all([sendA(), sendA()]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);

  // Also send an invitation in Course B.
  const invB = await invite(leaderB, leaderB.groupId, {
    email: student.email,
  }).expect(201);

  const before = await student.agent.get("/api/invitations").expect(200);
  expect(before.body.invitations).toHaveLength(2);
  expect(before.body.invitations[0].group.course).toHaveProperty("code");

  // Creating a group in Course A cancels Course A's pending invite, NOT Course B's!
  await create(student, courseA, "Own A").expect(201);

  const after = await student.agent.get("/api/invitations").expect(200);
  expect(after.body.invitations).toHaveLength(1);
  expect(after.body.invitations[0].id).toBe(invB.body.invitation.id);
});

it("accepts only one of two competing invitations in the same course", async () => {
  const a = await leader(courseA, "One");
  const b = await leader(courseA, "Two");
  const c = await account();
  await enroll(c, courseA);

  const invitations = await Promise.all([
    invite(a, a.groupId, { studentId: c.id }).expect(201),
    invite(b, b.groupId, { studentId: c.id }).expect(201),
  ]);

  const results = await Promise.all(
    invitations.map((res) => reply(c, res.body.invitation.id))
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);

  const rows = await prisma.invitation.findMany({ where: { studentId: c.id } });
  expect(rows.map((r) => r.status).sort()).toEqual(["ACCEPTED", "CANCELLED"]);

  const member = await prisma.membership.findUniqueOrThrow({
    where: { courseId_studentId: { courseId: courseA, studentId: c.id } },
  });
  expect(member.groupId).toBe(
    rows.find((r) => r.status === "ACCEPTED").groupId
  );

  await c.agent.get("/api/invitations").expect(200, { invitations: [] });
  await create(c, courseA).expect(409);
});

it("grants access to existing targeted work only after accepting an invitation", async () => {
  const a = await leader(courseA, "Target");
  const newcomer = await account();
  await enroll(newcomer, courseA);

  const task = await prisma.assignment.create({
    data: {
      courseId: courseA,
      professorId: prof.id,
      title: "Targeted",
      description: "Test",
      dueAt: new Date(Date.now() + 86_400_000),
      oneDriveUrl: "https://1drv.ms/f/demo",
      audience: "GROUPS",
      submissionType: "GROUP",
      targets: { create: { groupId: a.groupId } },
    },
  });

  const inv = await invite(a, a.groupId, { studentId: newcomer.id }).expect(201);

  // Pending invitation must NOT grant visibility.
  await newcomer.agent.get(`/api/assignments/${task.id}`).expect(404);

  await reply(newcomer, inv.body.invitation.id).expect(200);

  // Accepting unlocks visibility immediately.
  await newcomer.agent.get(`/api/assignments/${task.id}`).expect(200);
});