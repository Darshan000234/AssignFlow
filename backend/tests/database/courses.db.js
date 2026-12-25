import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import request from "supertest";
import { beforeAll, afterAll, expect, it } from "vitest";
import app from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";

const origin = "http://127.0.0.1:5173";
const password = "CourseTest-12345";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function token(length) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const userIds = [];
const courseIds = [];
let hash;
let profA;
let profB;
let studentA;
let studentB;

async function makeUser(role = "STUDENT") {
  const email = `${randomUUID()}@example.com`;
  const user = await prisma.user.create({
    data: { name: "Course Fixture", email, role, passwordHash: hash },
  });
  userIds.push(user.id);

  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({ email, password })
    .expect(200);

  return { ...user, agent };
}

beforeAll(async () => {
  const [row] = await prisma.$queryRaw`SELECT current_database() AS name`;
  if (process.env.NODE_ENV !== "test" || row.name !== "assignflow_test") {
    throw new Error("Wrong test database");
  }

  hash = await bcrypt.hash(password, 4);
  profA = await makeUser("ADMIN");
  profB = await makeUser("ADMIN");
  studentA = await makeUser("STUDENT");
  studentB = await makeUser("STUDENT");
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

it("restricts professor endpoints to ADMIN and prevents cross-professor access", async () => {
  await request(app).get("/api/admin/courses").expect(401);
  await studentA.agent.get("/api/admin/courses").expect(403);
  await profA.agent.get("/api/courses").expect(403);

  const code = `C${token(7)}`;
  const created = await profA.agent
    .post("/api/admin/courses")
    .set("Origin", origin)
    .send({ code: code.toLowerCase(), title: "Systems", description: "Core" })
    .expect(201);

  const course = created.body.course;
  courseIds.push(course.id);

  expect(course.code).toBe(code);
  expect(course.joinCode).toMatch(/^[A-Z0-9]{8}$/);

  // Duplicate course code rejected.
  await profA.agent
    .post("/api/admin/courses")
    .set("Origin", origin)
    .send({ code, title: "Duplicate" })
    .expect(409);

  // Another professor cannot view, edit, enroll into, or rotate join code.
  await profB.agent.get(`/api/admin/courses/${course.id}`).expect(404);
  await profB.agent
    .patch(`/api/admin/courses/${course.id}`)
    .set("Origin", origin)
    .send({ title: "Hijacked" })
    .expect(404);
  await profB.agent
    .post(`/api/admin/courses/${course.id}/enrollments`)
    .set("Origin", origin)
    .send({ email: studentA.email })
    .expect(404);
  await profB.agent
    .post(`/api/admin/courses/${course.id}/join-code`)
    .set("Origin", origin)
    .send({})
    .expect(404);
});

it("supports professor email enrollment and blocks duplicates and non-students", async () => {
  const created = await profA.agent
    .post("/api/admin/courses")
    .set("Origin", origin)
    .send({ code: `E${token(7)}`, title: "Enrollment Course" })
    .expect(201);

  const course = created.body.course;
  courseIds.push(course.id);

  await profA.agent
    .post(`/api/admin/courses/${course.id}/enrollments`)
    .set("Origin", origin)
    .send({ email: profB.email })
    .expect(404);

  await profA.agent
    .post(`/api/admin/courses/${course.id}/enrollments`)
    .set("Origin", origin)
    .send({ email: studentA.email.toUpperCase() })
    .expect(201);

  await profA.agent
    .post(`/api/admin/courses/${course.id}/enrollments`)
    .set("Origin", origin)
    .send({ email: studentA.email })
    .expect(409);

  const detail = await profA.agent
    .get(`/api/admin/courses/${course.id}`)
    .expect(200);

  expect(detail.body.course.studentCount).toBe(1);
  expect(detail.body.students[0].id).toBe(studentA.id);
});

it("supports join-code self-enrollment, hides private courses, and invalidates rotated codes", async () => {
  const created = await profA.agent
    .post("/api/admin/courses")
    .set("Origin", origin)
    .send({ code: `J${token(7)}`, title: "Join Course" })
    .expect(201);

  const course = created.body.course;
  courseIds.push(course.id);

  // Unenrolled student cannot peek at private course details.
  await studentA.agent.get(`/api/courses/${course.id}`).expect(404);

  // Invalid code returns 404 without leaking course info.
  await studentA.agent
    .post("/api/courses/join")
    .set("Origin", origin)
    .send({ joinCode: "ZZZZ9999" })
    .expect(404);

  // Join works case-insensitively and never exposes joinCode to students.
  const joined = await studentA.agent
    .post("/api/courses/join")
    .set("Origin", origin)
    .send({ joinCode: course.joinCode.toLowerCase() })
    .expect(201);

  expect(joined.body.course.id).toBe(course.id);
  expect(joined.body.course).not.toHaveProperty("joinCode");

  // Duplicate join rejected.
  await studentA.agent
    .post("/api/courses/join")
    .set("Origin", origin)
    .send({ joinCode: course.joinCode })
    .expect(409);

  const list = await studentA.agent.get("/api/courses").expect(200);
  const mine = list.body.courses.find((c) => c.id === course.id);
  expect(mine).toBeTruthy();
  expect(mine).not.toHaveProperty("joinCode");

  // Rotate join code -> old code fails, new code works for studentB.
  const rotated = await profA.agent
    .post(`/api/admin/courses/${course.id}/join-code`)
    .set("Origin", origin)
    .send({})
    .expect(200);

  expect(rotated.body.course.joinCode).not.toBe(course.joinCode);

  await studentB.agent
    .post("/api/courses/join")
    .set("Origin", origin)
    .send({ joinCode: course.joinCode })
    .expect(404);

  await studentB.agent
    .post("/api/courses/join")
    .set("Origin", origin)
    .send({ joinCode: rotated.body.course.joinCode })
    .expect(201);
});

it("computes real professor course analytics across individual and group tasks", async () => {
  const created = await profA.agent
    .post("/api/admin/courses")
    .set("Origin", origin)
    .send({ code: `A${token(7)}`, title: "Analytics Course" })
    .expect(201);

  const course = created.body.course;
  courseIds.push(course.id);

  await prisma.enrollment.createMany({
    data: [
      { courseId: course.id, studentId: studentA.id },
      { courseId: course.id, studentId: studentB.id },
    ],
  });

  const group = await prisma.$transaction(async (tx) => {
  const createdGroup = await tx.studyGroup.create({
    data: {
      courseId: course.id,
      creatorId: studentA.id,
      name: "Team One",
    },
  });

  await tx.membership.createMany({
    data: [
      {
        courseId: course.id,
        groupId: createdGroup.id,
        studentId: studentA.id,
      },
      {
        courseId: course.id,
        groupId: createdGroup.id,
        studentId: studentB.id,
      },
    ],
  });

  return createdGroup;
});

  const future = new Date(Date.now() + 86_400_000);
  const past = new Date(Date.now() - 86_400_000);

  // 1) INDIVIDUAL ALL (2 slots): studentA confirmed, studentB overdue.
  const ind = await prisma.assignment.create({
    data: {
      courseId: course.id,
      professorId: profA.id,
      title: "Solo",
      description: "Test",
      dueAt: past,
      oneDriveUrl: "https://onedrive.live.com/?cid=test",
      audience: "ALL",
      submissionType: "INDIVIDUAL",
      confirmations: {
        create: {
          studentId: studentA.id,
          confirmedAt: new Date(Date.now() - 172_800_000),
        },
      },
    },
  });

  // 2) GROUP GROUPS (1 slot): Team One acknowledged on time.
  await prisma.assignment.create({
    data: {
      courseId: course.id,
      professorId: profA.id,
      title: "Team",
      description: "Test",
      dueAt: future,
      oneDriveUrl: "https://onedrive.live.com/?cid=test",
      audience: "GROUPS",
      submissionType: "GROUP",
      targets: { create: { groupId: group.id } },
      groupAcknowledgments: {
        create: { groupId: group.id, acknowledgedById: studentA.id },
      },
    },
  });

  const profList = await profA.agent.get("/api/admin/courses").expect(200);
  const stats = profList.body.courses.find((c) => c.id === course.id);

  expect(stats.studentCount).toBe(2);
  expect(stats.groupCount).toBe(1);
  expect(stats.assignmentCount).toBe(2);
  expect(stats.analytics).toEqual({
    confirmed: 2,
    late: 0,
    pending: 0,
    overdue: 1,
    completed: 2,
    totalSlots: 3,
    completionPercent: 67,
  });

  // Student A sees both assignments completed (100%); late-joiner flag is false.
  const studentDetail = await studentA.agent
    .get(`/api/courses/${course.id}`)
    .expect(200);

  expect(studentDetail.body.course).not.toHaveProperty("joinCode");
  expect(studentDetail.body.myGroup.isLeader).toBe(true);
  expect(
    studentDetail.body.assignments.find((a) => a.id === ind.id).mySubmission
      .status
  ).toBe("CONFIRMED");
  expect(
    studentDetail.body.assignments.find((a) => a.title === "Team").mySubmission
  ).toMatchObject({
    status: "ACKNOWLEDGED",
    isAcknowledged: true,
    joinedAfterAcknowledgment: false,
  });
});