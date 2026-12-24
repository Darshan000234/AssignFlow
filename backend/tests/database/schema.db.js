import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, afterAll, expect, it } from "vitest";
import { prisma as db } from "../../src/config/prisma.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function token(length) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const [admin, first, second, student, outsider] = Array.from(
  { length: 5 },
  () => randomUUID()
);
const courseA = randomUUID();
const courseB = randomUUID();
const groupA = randomUUID();
const groupB = randomUUID();
const groupC = randomUUID();
const assignmentId = randomUUID();
const groupAssignmentId = randomUUID();

const userIds = [admin, first, second, student, outsider];
const courseIds = [courseA, courseB];
const groupIds = [groupA, groupB, groupC];
const assignmentIds = [assignmentId, groupAssignmentId];

const courseACode = `A${token(7)}`;
const courseBCode = `B${token(7)}`;
const courseAJoin = `J${token(7)}`;
const courseBJoin = `K${token(7)}`;
const email = (id) => `${id}@test.example`;

let safeToClean = false;

beforeAll(async () => {
  const [row] = await db.$queryRaw`SELECT current_database() AS name`;
  if (process.env.NODE_ENV !== "test" || row.name !== "assignflow_test") {
    throw new Error("Refusing to write outside assignflow_test.");
  }
  safeToClean = true;

  await db.$transaction(async (tx) => {
    await tx.user.createMany({
      data: userIds.map((id) => ({
        id,
        name: "Fixture",
        email: email(id),
        passwordHash: "unusable",
        ...(id === admin ? { role: "ADMIN" } : {}),
      })),
    });

    await tx.course.createMany({
      data: [
        {
          id: courseA,
          code: courseACode,
          title: "Course A",
          joinCode: courseAJoin,
          professorId: admin,
        },
        {
          id: courseB,
          code: courseBCode,
          title: "Course B",
          joinCode: courseBJoin,
          professorId: admin,
        },
      ],
    });

    // outsider is intentionally NOT enrolled in either course.
    // second is intentionally NOT enrolled in courseB.
    await tx.enrollment.createMany({
      data: [
        { courseId: courseA, studentId: first },
        { courseId: courseA, studentId: second },
        { courseId: courseA, studentId: student },
        { courseId: courseB, studentId: first },
        { courseId: courseB, studentId: student },
      ],
    });

    await tx.studyGroup.createMany({
      data: [
        { id: groupA, courseId: courseA, creatorId: first, name: "First" },
        { id: groupB, courseId: courseA, creatorId: second, name: "Second" },
        { id: groupC, courseId: courseB, creatorId: first, name: "Third" },
      ],
    });

    await tx.membership.createMany({
      data: [
        { courseId: courseA, studentId: first, groupId: groupA },
        { courseId: courseA, studentId: second, groupId: groupB },
        { courseId: courseB, studentId: first, groupId: groupC },
      ],
    });

    await tx.assignment.create({
      data: {
        id: assignmentId,
        courseId: courseA,
        professorId: admin,
        title: "Individual Fixture",
        description: "Test",
        audience: "GROUPS",
        dueAt: new Date("2030-01-15T10:30:00+05:30"),
        oneDriveUrl: "https://onedrive.live.com/?cid=test",
        targets: { create: { groupId: groupA } },
      },
    });

    await tx.assignment.create({
      data: {
        id: groupAssignmentId,
        courseId: courseA,
        professorId: admin,
        title: "Group Fixture",
        description: "Test",
        audience: "GROUPS",
        submissionType: "GROUP",
        dueAt: new Date("2030-01-20T10:30:00+05:30"),
        oneDriveUrl: "https://onedrive.live.com/?cid=test",
        targets: { create: { groupId: groupA } },
      },
    });
  });
});

afterAll(async () => {
  try {
    if (safeToClean) {
      // Clean only records created by this run, in strict foreign-key order.
      await db.$transaction([
        db.groupAcknowledgment.deleteMany({
          where: { assignmentId: { in: assignmentIds } },
        }),
        db.assignment.deleteMany({ where: { id: { in: assignmentIds } } }),
        db.studyGroup.deleteMany({ where: { id: { in: groupIds } } }),
        db.enrollment.deleteMany({ where: { courseId: { in: courseIds } } }),
        db.course.deleteMany({ where: { id: { in: courseIds } } }),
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

it("defaults a new assignment submissionType to INDIVIDUAL", async () => {
  const task = await db.assignment.findUniqueOrThrow({
    where: { id: assignmentId },
  });
  expect(task.submissionType).toBe("INDIVIDUAL");
});

it("prevents duplicate email addresses", async () => {
  await expect(
    db.user.create({
      data: {
        name: "Duplicate",
        email: email(first),
        passwordHash: "unused",
      },
    })
  ).rejects.toMatchObject({ code: "P2002" });
});

it("rejects email addresses that have not been normalized", async () => {
  await expect(
    db.user.update({
      where: { id: first },
      data: { email: email(first).toUpperCase() },
    })
  ).rejects.toThrow();
});

it("enforces unique and normalized course codes and join codes", async () => {
  await expect(
    db.course.create({
      data: {
        code: courseACode,
        title: "Dup Code",
        joinCode: `M${token(7)}`,
        professorId: admin,
      },
    })
  ).rejects.toMatchObject({ code: "P2002" });

  await expect(
    db.course.create({
      data: {
        code: `N${token(7)}`,
        title: "Dup Join",
        joinCode: courseAJoin,
        professorId: admin,
      },
    })
  ).rejects.toMatchObject({ code: "P2002" });

  await expect(
    db.course.update({
      where: { id: courseA },
      data: { code: courseACode.toLowerCase() },
    })
  ).rejects.toThrow();

  await expect(
    db.course.update({
      where: { id: courseA },
      data: { joinCode: "bad" },
    })
  ).rejects.toThrow();
});

it("prevents duplicate course enrollments", async () => {
  await expect(
    db.enrollment.create({ data: { courseId: courseA, studentId: first } })
  ).rejects.toMatchObject({ code: "P2002" });
});

it("allows the same student to belong to different groups across different courses", async () => {
  const memberships = await db.membership.findMany({
    where: { studentId: first },
    orderBy: { courseId: "asc" },
  });
  expect(memberships).toHaveLength(2);
  expect(new Set(memberships.map((m) => m.courseId)).size).toBe(2);
  expect(new Set(memberships.map((m) => m.groupId)).size).toBe(2);
});

it("allows an invitation per group and enforces the pending default", async () => {
  const data = { groupId: groupB, studentId: first };
  const invite = await db.invitation.create({ data });
  expect(invite.status).toBe("PENDING");
  await expect(db.invitation.create({ data })).rejects.toMatchObject({
    code: "P2002",
  });
});

it("allows only one of two competing membership writes in the same course", async () => {
  const results = await Promise.allSettled(
    [groupA, groupB].map((groupId) =>
      db.membership.create({
        data: { courseId: courseA, studentId: student, groupId },
      })
    )
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find((r) => r.status === "rejected").reason.code).toBe(
    "P2002"
  );
  expect(
    await db.membership.count({
      where: { courseId: courseA, studentId: student },
    })
  ).toBe(1);
});

it("rejects group creation and membership for unenrolled students", async () => {
  await expect(
    db.studyGroup.create({
      data: { courseId: courseA, creatorId: outsider, name: "Unenrolled" },
    })
  ).rejects.toMatchObject({ code: "P2003" });

  await expect(
    db.membership.create({
      data: { courseId: courseA, groupId: groupA, studentId: outsider },
    })
  ).rejects.toMatchObject({ code: "P2003" });
});

it("rejects a membership whose courseId does not match the group course", async () => {
  // student IS enrolled in courseB, so only the composite group FK rejects this.
  await expect(
    db.membership.create({
      data: { courseId: courseB, groupId: groupA, studentId: student },
    })
  ).rejects.toMatchObject({ code: "P2003" });
});

it("rolls back a new group if the membership insert fails", async () => {
  const id = randomUUID();
  await expect(
    db.$transaction([
      db.studyGroup.create({
        data: { id, courseId: courseA, creatorId: student, name: "Rollback" },
      }),
      db.membership.create({
        data: { courseId: courseA, groupId: id, studentId: first },
      }),
    ])
  ).rejects.toMatchObject({ code: "P2002" });
  expect(await db.studyGroup.findUnique({ where: { id } })).toBeNull();
});

it("rejects duplicate assignment targets", async () => {
  await expect(
    db.assignmentGroup.create({
      data: { assignmentId, groupId: groupA },
    })
  ).rejects.toMatchObject({ code: "P2002" });
});

it("rejects a reference to a missing group", async () => {
  await expect(
    db.assignmentGroup.create({
      data: { assignmentId, groupId: randomUUID() },
    })
  ).rejects.toMatchObject({ code: "P2003" });
});

it("preserves the instant represented by an offset due date", async () => {
  const task = await db.assignment.findUniqueOrThrow({
    where: { id: assignmentId },
  });
  expect(task.dueAt.toISOString()).toBe("2030-01-15T05:00:00.000Z");
});

it("allows one confirmation per student and preserves its timestamp on retry", async () => {
  const data = { assignmentId, studentId: first };
  const save = () =>
    db.confirmation.createMany({ data: [data], skipDuplicates: true });
  const results = await Promise.all([save(), save()]);
  expect(results.map((r) => r.count).sort()).toEqual([0, 1]);
  const before = await db.confirmation.findFirstOrThrow({ where: data });
  expect((await save()).count).toBe(0);
  const after = await db.confirmation.findFirstOrThrow({ where: data });
  expect(after.confirmedAt).toEqual(before.confirmedAt);
});

it("allows one group acknowledgment and preserves original actor and timestamp", async () => {
  const save = (acknowledgedById) =>
    db.groupAcknowledgment.createMany({
      data: [
        {
          assignmentId: groupAssignmentId,
          groupId: groupA,
          acknowledgedById,
        },
      ],
      skipDuplicates: true,
    });

  const results = await Promise.all([save(first), save(second)]);
  expect(results.map((r) => r.count).sort()).toEqual([0, 1]);

  const key = {
    assignmentId_groupId: {
      assignmentId: groupAssignmentId,
      groupId: groupA,
    },
  };
  const before = await db.groupAcknowledgment.findUniqueOrThrow({ where: key });
  expect((await save(first)).count).toBe(0);
  expect((await save(second)).count).toBe(0);
  const after = await db.groupAcknowledgment.findUniqueOrThrow({ where: key });

  expect(after.confirmedAt).toEqual(before.confirmedAt);
  expect(after.acknowledgedById).toBe(before.acknowledgedById);
});