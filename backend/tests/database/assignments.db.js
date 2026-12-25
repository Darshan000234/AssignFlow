import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import request from "supertest";
import { beforeAll, afterAll, expect, it } from "vitest";
import app from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";

const origin = "http://127.0.0.1:5173";
const password = "AssignmentTest-123";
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
let alpha;
let beta;
let guest;
let outsider;
let courseA;
let courseB;
let groupA;
let groupB;
let foreignGroup;

async function account(role = "STUDENT") {
  const email = `${randomUUID()}@example.com`;
  const { id } = await prisma.user.create({
    data: { name: "Fixture", email, passwordHash: hash, role },
  });
  userIds.push(id);

  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({ email, password })
    .expect(200);

  return { id, agent };
}

async function createGroup(courseId, leaderId, name) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.studyGroup.create({
      data: { courseId, creatorId: leaderId, name },
    });

    await tx.membership.createMany({
      data: [{ courseId, groupId: created.id, studentId: leaderId }],
    });

    return created.id;
  });
}

beforeAll(async () => {
  const [row] = await prisma.$queryRaw`SELECT current_database() AS name`;
  if (process.env.NODE_ENV !== "test" || row.name !== "assignflow_test") {
    throw new Error("Wrong test database");
  }

  hash = await bcrypt.hash(password, 4);

  prof = await account("ADMIN");
  other = await account("ADMIN");

  alpha = await account();
  beta = await account();
  guest = await account();
  outsider = await account(); // NOT enrolled in courseA

  const createdA = await prisma.course.create({
    data: {
      code: `A${token(7)}`,
      title: "Course A",
      joinCode: `J${token(7)}`,
      professorId: prof.id,
    },
  });
  const createdB = await prisma.course.create({
    data: {
      code: `B${token(7)}`,
      title: "Course B",
      joinCode: `K${token(7)}`,
      professorId: other.id,
    },
  });

  courseA = createdA.id;
  courseB = createdB.id;
  courseIds.push(courseA, courseB);

  await prisma.enrollment.createMany({
    data: [
      { courseId: courseA, studentId: alpha.id },
      { courseId: courseA, studentId: beta.id },
      { courseId: courseA, studentId: guest.id },
      { courseId: courseB, studentId: outsider.id },
    ],
  });

  groupA = await createGroup(courseA, alpha.id, "Alpha");
  groupB = await createGroup(courseA, beta.id, "Beta");
  foreignGroup = await createGroup(courseB, outsider.id, "Foreign");

  // Pending invitation must never grant assignment access.
  await prisma.invitation.create({
    data: { groupId: groupA, studentId: guest.id, status: "PENDING" },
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

const base = () => ({
  courseId: courseA,
  title: "Database design",
  description: "Submit an ER diagram",
  dueAt: new Date(Date.now() + 86_400_000).toISOString(),
  oneDriveUrl: "https://1drv.ms/f/example-test",
  submissionType: "INDIVIDUAL",
  audience: "ALL",
});

const create = (user, changes = {}) =>
  user.agent
    .post("/api/admin/assignments")
    .set("Origin", origin)
    .send({ ...base(), ...changes });

const edit = (user, id, changes) =>
  user.agent
    .patch(`/api/admin/assignments/${id}`)
    .set("Origin", origin)
    .send(changes);

const remove = (user, id) =>
  user.agent.delete(`/api/admin/assignments/${id}`).set("Origin", origin);

const detail = (user, id) => user.agent.get(`/api/assignments/${id}`);

it("requires authentication and scopes group lists strictly to professor courses", async () => {
  await request(app).get("/api/assignments").expect(401);
  await create(alpha).expect(403);
  await edit(beta, randomUUID(), { title: "Other title" }).expect(403);
  await remove(alpha, randomUUID()).expect(403);
  await guest.agent.get("/api/admin/groups").expect(403);
  await guest.agent.get(`/api/admin/courses/${courseA}/groups`).expect(403);

  // Cross-professor course groups blocked.
  await other.agent.get(`/api/admin/courses/${courseA}/groups`).expect(404);

  const scoped = await prof.agent
    .get(`/api/admin/courses/${courseA}/groups`)
    .expect(200);
  expect(scoped.body.groups.map((g) => g.id).sort()).toEqual(
    [groupA, groupB].sort()
  );

  // Legacy /admin/groups only includes this professor's own courses.
  const allMine = await prof.agent.get("/api/admin/groups").expect(200);
  expect(allMine.body.groups.some((g) => g.id === foreignGroup)).toBe(false);
  expect(allMine.body.groups.find((g) => g.id === groupA)._count.memberships).toBe(1);
});

it("shows INDIVIDUAL ALL assignments to enrolled students and hides from unenrolled", async () => {
  const { body } = await create(prof).expect(201);
  const task = body.assignment;

  expect(task.targets).toEqual([]);
  expect(task.professorId).toBe(prof.id);
  expect(task.course.id).toBe(courseA);
  expect(task.submissionType).toBe("INDIVIDUAL");

  await detail(guest, task.id).expect(200);
  const list = await guest.agent.get("/api/assignments").expect(200);
  expect(list.body.assignments.some((a) => a.id === task.id)).toBe(true);

  // Unenrolled student cannot view or list it.
  await detail(outsider, task.id).expect(404);
  const outsiderList = await outsider.agent.get("/api/assignments").expect(200);
  expect(outsiderList.body.assignments.some((a) => a.id === task.id)).toBe(false);
});

it("protects list and OneDrive link for targeted work", async () => {
  const { body } = await create(prof, {
    audience: "GROUPS",
    groupIds: [groupA],
  }).expect(201);

  const id = body.assignment.id;
  const allowed = await detail(alpha, id).expect(200);
  expect(allowed.body.assignment.oneDriveUrl).toBe(base().oneDriveUrl);
  expect(allowed.body.assignment).not.toHaveProperty("targets");

  for (const user of [beta, guest, outsider, other]) {
    await detail(user, id).expect(404);
    const list = await user.agent.get("/api/assignments").expect(200);
    expect(list.body.assignments.some((a) => a.id === id)).toBe(false);
  }
});

it("targets multiple groups in the same course and supports GROUP submissionType", async () => {
  const { body } = await create(prof, {
    submissionType: "GROUP",
    audience: "GROUPS",
    groupIds: [groupA, groupB],
  }).expect(201);

  expect(body.assignment.submissionType).toBe("GROUP");
  expect(body.assignment.targets).toHaveLength(2);

  await detail(alpha, body.assignment.id).expect(200);
  await detail(beta, body.assignment.id).expect(200);
  await detail(guest, body.assignment.id).expect(404);
});

it("rejects GROUP with ALL, malformed audience selections, and owner spoofing", async () => {
  await create(prof, { submissionType: "GROUP", audience: "ALL" }).expect(400);
  await create(prof, { groupIds: [groupA] }).expect(400);
  await create(prof, { audience: "GROUPS" }).expect(400);
  await create(prof, { audience: "GROUPS", groupIds: [groupA, groupA] }).expect(400);
  await create(prof, { professorId: other.id }).expect(400);
  await detail(alpha, "invalid").expect(400);
});

it("rejects creating in another professor's course or targeting cross-course/missing groups", async () => {
  await create(other, { courseId: courseA }).expect(404);

  const crossTitle = randomUUID();
  await create(prof, {
    title: crossTitle,
    audience: "GROUPS",
    groupIds: [groupA, foreignGroup],
  }).expect(400);
  expect(await prisma.assignment.count({ where: { title: crossTitle } })).toBe(0);

  const missingTitle = randomUUID();
  await create(prof, {
    title: missingTitle,
    audience: "GROUPS",
    groupIds: [groupA, randomUUID()],
  }).expect(400);
  expect(await prisma.assignment.count({ where: { title: missingTitle } })).toBe(0);
});

it("rejects invalid deadlines, blank titles and misleading links", async () => {
  await create(prof, { dueAt: "2020-01-01T00:00:00Z" }).expect(400);
  await create(prof, { dueAt: "2030-02-30T10:00:00Z" }).expect(400);
  await create(prof, { title: "   " }).expect(400);

  const invalidLinks = [
    "http://1drv.ms/f/test",
    "https://onedrive.live.com.example.org/f/test",
    "https://user@1drv.ms/f/test",
    "https://onedrive.live.com/",
  ];

  for (const oneDriveUrl of invalidLinks) {
    await create(prof, { oneDriveUrl }).expect(400);
  }
});

it("allows only owning professor to patch editable fields and keeps metadata immutable", async () => {
  const { body } = await create(prof).expect(201);
  const id = body.assignment.id;

  await edit(other, id, { title: "Wrong owner" }).expect(404);
  await edit(prof, id, {}).expect(400);
  await edit(prof, id, { audience: "GROUPS" }).expect(400);
  await edit(prof, id, { groupIds: [groupA] }).expect(400);
  await edit(prof, id, { courseId: courseB }).expect(400);
  await edit(prof, id, { submissionType: "GROUP" }).expect(400);

  const changes = {
    title: "Revised title",
    description: "Updated instructions",
    dueAt: new Date(Date.now() + 172_800_000).toISOString(),
    oneDriveUrl: "https://college-my.sharepoint.com/:f:/s/demo",
  };

  await edit(prof, id, changes).expect(200);
  const updated = await detail(guest, id).expect(200);
  expect(updated.body.assignment).toMatchObject(changes);
});

it("allows deleting empty assignments and blocks deletion when student or group activity exists", async () => {
  // 1) Empty assignment can be deleted cleanly by owning professor only.
  const emptyRes = await create(prof, {
    audience: "GROUPS",
    groupIds: [groupA],
  }).expect(201);
  const emptyId = emptyRes.body.assignment.id;

  await remove(other, emptyId).expect(404);
  await remove(prof, emptyId).expect(204);
  expect(await prisma.assignment.findUnique({ where: { id: emptyId } })).toBeNull();

  // 2) Assignment with individual Confirmation is blocked (409).
  const indRes = await create(prof).expect(201);
  const indId = indRes.body.assignment.id;
  await prisma.confirmation.create({
    data: { assignmentId: indId, studentId: alpha.id },
  });
  const blockedInd = await remove(prof, indId).expect(409);
  expect(blockedInd.body.error.code).toBe("ASSIGNMENT_HAS_ACTIVITY");

  // 3) Assignment with GroupAcknowledgment is blocked (409).
  const grpRes = await create(prof, {
    submissionType: "GROUP",
    audience: "GROUPS",
    groupIds: [groupA],
  }).expect(201);
  const grpId = grpRes.body.assignment.id;
  await prisma.groupAcknowledgment.create({
    data: { assignmentId: grpId, groupId: groupA, acknowledgedById: alpha.id },
  });
  const blockedGrp = await remove(prof, grpId).expect(409);
  expect(blockedGrp.body.error.code).toBe("ASSIGNMENT_HAS_ACTIVITY");
});

it("filters GET /assignments by courseId cleanly", async () => {
  const { body } = await create(prof).expect(201);
  const filtered = await alpha.agent
    .get(`/api/assignments?courseId=${courseA}`)
    .expect(200);
  expect(filtered.body.assignments.some((a) => a.id === body.assignment.id)).toBe(true);

  const empty = await alpha.agent
    .get(`/api/assignments?courseId=${courseB}`)
    .expect(200);
  expect(empty.body.assignments).toEqual([]);

  await alpha.agent.get("/api/assignments?courseId=bad-id").expect(400);
});