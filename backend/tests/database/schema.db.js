import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, expect, it } from "vitest";
import { prisma as db } from "../../src/config/prisma.js";

const [admin, first, second, student] = Array.from({ length: 4 }, () => randomUUID());
const groupA = randomUUID();
const groupB = randomUUID();
const assignmentId = randomUUID();
const userIds = [admin, first, second, student];
const groupIds = [groupA, groupB];
const email = (id) => `${id}@test.example`;
let safeToClean = false;

beforeAll(async () => {
  const [row] = await db.$queryRaw`SELECT current_database() AS name`;
  if (process.env.NODE_ENV !== "test" || row.name !== "assignflow_test") {
    throw new Error("Refusing to write outside assignflow_test.");
  }
  safeToClean = true;
  await db.$transaction(async (tx) => {
    await tx.user.createMany({ data: userIds.map((id) => ({
      id, name: "Fixture", email: email(id), passwordHash: "unusable",
      ...(id === admin ? { role: "ADMIN" } : {}),
    })) });
    await tx.studyGroup.createMany({ data: [
      { id: groupA, creatorId: first, name: "First" },
      { id: groupB, creatorId: second, name: "Second" },
    ] });
    await tx.membership.createMany({ data: [
      { studentId: first, groupId: groupA }, { studentId: second, groupId: groupB },
    ] });
    await tx.assignment.create({ data: {
      id: assignmentId, professorId: admin, title: "Fixture", description: "Test",
      audience: "GROUPS", dueAt: new Date("2030-01-15T10:30:00+05:30"),
      oneDriveUrl: "https://onedrive.live.com/", targets: { create: { groupId: groupA } },
    } });
  });
});

afterAll(async () => {
  try {
    if (safeToClean) {
      // Clean only the records created by this run, in foreign key order.
      await db.$transaction([
        db.assignment.deleteMany({ where: { id: assignmentId } }),
        db.studyGroup.deleteMany({ where: { id: { in: groupIds } } }),
        db.user.deleteMany({ where: { id: { in: userIds } } }),
      ]);
    }
  } finally {
    await db.$disconnect();
  }
});

it("defaults a new account to STUDENT", async () => {
  const user = await db.user.findUniqueOrThrow({ where: { id: first } });
  expect(user.role).toBe("STUDENT");
});

it("prevents duplicate email addresses", async () => {
  await expect(db.user.create({ data: {
    name: "Duplicate", email: email(first), passwordHash: "unused",
  } })).rejects.toMatchObject({ code: "P2002" });
});

it("rejects email addresses that have not been normalized", async () => {
  await expect(db.user.update({
    where: { id: first }, data: { email: email(first).toUpperCase() },
  })).rejects.toThrow();
});

it("allows an invitation per group and enforces the pending default", async () => {
  const data = { groupId: groupB, studentId: first };
  const invite = await db.invitation.create({ data });
  expect(invite.status).toBe("PENDING");
  await expect(db.invitation.create({ data })).rejects.toMatchObject({ code: "P2002" });
});

it("allows only one of two competing membership writes", async () => {
  const results = await Promise.allSettled(groupIds.map((groupId) =>
    db.membership.create({ data: { studentId: student, groupId } })));
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.find((result) => result.status === "rejected").reason.code).toBe("P2002");
  expect(await db.membership.count({ where: { studentId: student } })).toBe(1);
});

it("rolls back a new group if the membership insert fails", async () => {
  const id = randomUUID();
  await expect(db.$transaction([
    db.studyGroup.create({ data: { id, creatorId: student, name: "Rollback" } }),
    db.membership.create({ data: { groupId: id, studentId: first } }),
  ])).rejects.toMatchObject({ code: "P2002" });
  expect(await db.studyGroup.findUnique({ where: { id } })).toBeNull();
});

it("rejects duplicate assignment targets", async () => {
  await expect(db.assignmentGroup.create({
    data: { assignmentId, groupId: groupA },
  })).rejects.toMatchObject({ code: "P2002" });
});

it("rejects a reference to a missing group", async () => {
  await expect(db.assignmentGroup.create({
    data: { assignmentId, groupId: randomUUID() },
  })).rejects.toMatchObject({ code: "P2003" });
});

it("preserves the instant represented by an offset due date", async () => {
  const task = await db.assignment.findUniqueOrThrow({ where: { id: assignmentId } });
  expect(task.dueAt.toISOString()).toBe("2030-01-15T05:00:00.000Z");
});

it("allows one confirmation per student and preserves its timestamp on retry", async () => {
  const data = { assignmentId, studentId: first };
  const save = () => db.confirmation.createMany({ data: [data], skipDuplicates: true });
  const results = await Promise.all([save(), save()]);
  expect(results.map((result) => result.count).sort()).toEqual([0, 1]);
  const before = await db.confirmation.findFirstOrThrow({ where: data });
  expect((await save()).count).toBe(0);
  const after = await db.confirmation.findFirstOrThrow({ where: data });
  expect(after.confirmedAt).toEqual(before.confirmedAt);
});
