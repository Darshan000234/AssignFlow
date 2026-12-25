import { prisma } from "../../config/prisma.js";

import { AppError } from "../../utils/AppError.js";

const professor = {
  select: {
    name: true,
  },
};

const courseSummary = {
  select: {
    id: true,
    code: true,
    title: true,
  },
};

const userSummary = {
  select: {
    id: true,
    name: true,
    email: true,
  },
};

const adminDetails = {
  course: courseSummary,
  professor,
  targets: {
    select: {
      group: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
};

const missing = () =>
  new AppError(404, "ASSIGNMENT_NOT_FOUND", "Assignment not found");

const missingCourse = () =>
  new AppError(404, "COURSE_NOT_FOUND", "Course not found");

// Consistent assignment-level row lock shared by deleteAssignment and
// confirmSubmission to eliminate delete-vs-submit/ack race conditions.
export async function lockAssignment(tx, assignmentId, professorId = null) {
  const rows = professorId
    ? await tx.$queryRaw`
        SELECT id
        FROM "Assignment"
        WHERE id = ${assignmentId}::uuid
          AND "professorId" = ${professorId}::uuid
        FOR UPDATE
      `
    : await tx.$queryRaw`
        SELECT id
        FROM "Assignment"
        WHERE id = ${assignmentId}::uuid
        FOR UPDATE
      `;

  return rows.length > 0;
}

// Reused by assignment retrieval and submission confirmation authorization.
// Always requires active enrollment in the assignment's course.
export function studentVisibility(studentId, courseId = null) {
  return {
    ...(courseId ? { courseId } : {}),
    course: {
      enrollments: {
        some: {
          studentId,
        },
      },
    },
    OR: [
      {
        audience: "ALL",
        submissionType: "INDIVIDUAL",
      },
      {
        targets: {
          some: {
            group: {
              memberships: {
                some: {
                  studentId,
                },
              },
            },
          },
        },
      },
    ],
  };
}

export function submissionState(
  dueAt,
  confirmedAt = null,
  now = new Date()
) {
  const status = confirmedAt
    ? confirmedAt > dueAt
      ? "LATE"
      : "CONFIRMED"
    : now > dueAt
      ? "OVERDUE"
      : "PENDING";

  return {
    status,
    confirmedAt,
  };
}

async function loadStudentMemberships(studentId, courseId = null, includeMembers = false) {
  const rows = await prisma.membership.findMany({
    where: {
      studentId,
      ...(courseId ? { courseId } : {}),
    },
    select: {
      courseId: true,
      groupId: true,
      joinedAt: true,
      group: {
        select: {
          id: true,
          name: true,
          creatorId: true,
          creator: {
            select: {
              id: true,
              name: true,
            },
          },
          ...(includeMembers
            ? {
                memberships: {
                  where: { student: { role: "STUDENT" } },
                  orderBy: { joinedAt: "asc" },
                  select: {
                    joinedAt: true,
                    student: userSummary,
                  },
                },
              }
            : {}),
        },
      },
    },
  });

  return new Map(rows.map((row) => [row.courseId, row]));
}

function formatStudentAssignment(row, membershipByCourse, includeMembers, now) {
  const { confirmations, groupAcknowledgments, ...assignment } = row;
  const membership = membershipByCourse.get(row.courseId) ?? null;

  let mySubmission;
  let ack = null;

  if (row.submissionType === "GROUP") {
    ack =
      membership && Array.isArray(groupAcknowledgments)
        ? groupAcknowledgments.find((item) => item.groupId === membership.groupId) ??
          null
        : null;

    const base = submissionState(row.dueAt, ack?.confirmedAt ?? null, now);
    const status = base.status === "CONFIRMED" ? "ACKNOWLEDGED" : base.status;

    mySubmission = {
      status,
      confirmedAt: base.confirmedAt,
      isAcknowledged: Boolean(ack),
      acknowledgedBy: ack ? ack.acknowledgedBy : null,
      joinedAfterAcknowledgment: Boolean(
        ack && membership && membership.joinedAt > ack.confirmedAt
      ),
    };
  } else {
    const confirmedAt = confirmations[0]?.confirmedAt ?? null;
    const base = submissionState(row.dueAt, confirmedAt, now);

    mySubmission = {
      ...base,
      isAcknowledged: Boolean(confirmedAt),
      acknowledgedBy: null,
      joinedAfterAcknowledgment: false,
    };
  }

  const myGroup = membership
    ? {
        id: membership.group.id,
        name: membership.group.name,
        isLeader: membership.group.creatorId === membership.studentId,
        leader: membership.group.creator,
        ...(includeMembers && membership.group.memberships
          ? {
              members: membership.group.memberships.map((m) => ({
                ...m.student,
                joinedAt: m.joinedAt,
                isLeader: m.student.id === membership.group.creatorId,
                joinedAfterAcknowledgment: Boolean(
                  ack && m.joinedAt > ack.confirmedAt
                ),
              })),
            }
          : {}),
      }
    : null;

  return {
    ...assignment,
    mySubmission,
    myGroup,
  };
}

export function listGroups(professorId) {
  return prisma.studyGroup.findMany({
    where: {
      course: {
        professorId,
      },
    },
    select: {
      id: true,
      courseId: true,
      name: true,
      course: courseSummary,
      _count: {
        select: {
          memberships: true,
        },
      },
    },
    orderBy: [{ course: { code: "asc" } }, { name: "asc" }, { id: "asc" }],
  });
}

export async function listCourseGroups(professorId, courseId) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, professorId },
    select: { id: true },
  });

  if (!course) {
    throw missingCourse();
  }

  return prisma.studyGroup.findMany({
    where: { courseId },
    select: {
      id: true,
      courseId: true,
      name: true,
      creatorId: true,
      creator: {
        select: {
          id: true,
          name: true,
        },
      },
      _count: {
        select: {
          memberships: true,
        },
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function createAssignment(professorId, input) {
  const { groupIds, courseId, ...fields } = input;

  return prisma.$transaction(async (tx) => {
    const course = await tx.course.findFirst({
      where: { id: courseId, professorId },
      select: { id: true },
    });

    if (!course) {
      throw missingCourse();
    }

    if (groupIds.length) {
      const validGroups = await tx.studyGroup.findMany({
        where: {
          id: { in: groupIds },
          courseId,
        },
        select: { id: true },
      });

      if (validGroups.length !== groupIds.length) {
        throw new AppError(
          400,
          "INVALID_GROUP",
          "One or more groups do not exist in this course"
        );
      }
    }

    return tx.assignment.create({
      data: {
        ...fields,
        courseId,
        professorId,
        // AssignmentGroup has a simple composite PK (assignmentId, groupId).
        targets: {
          create: groupIds.map((groupId) => ({
            groupId,
          })),
        },
      },
      include: adminDetails,
    });
  });
}

export async function listAssignments(user, courseId = null) {
  if (user.role === "ADMIN") {
    return prisma.assignment.findMany({
      where: {
        professorId: user.id,
        ...(courseId ? { courseId } : {}),
      },
      include: adminDetails,
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    });
  }

  if (user.role !== "STUDENT") {
    throw new AppError(403, "FORBIDDEN", "Permission denied");
  }

  const membershipByCourse = await loadStudentMemberships(user.id, courseId, false);
  const myGroupIds = [...membershipByCourse.values()].map((m) => m.groupId);

  const rows = await prisma.assignment.findMany({
    where: studentVisibility(user.id, courseId),
    include: {
      course: courseSummary,
      professor,
      confirmations: {
        where: { studentId: user.id },
        select: { confirmedAt: true },
      },
      groupAcknowledgments: myGroupIds.length
        ? {
            where: { groupId: { in: myGroupIds } },
            select: {
              groupId: true,
              confirmedAt: true,
              acknowledgedBy: { select: { id: true, name: true } },
            },
          }
        : false,
    },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
  });

  // Attach studentId so formatStudentAssignment can compute isLeader cleanly.
  for (const m of membershipByCourse.values()) {
    m.studentId = user.id;
  }

  const now = new Date();
  return rows.map((row) =>
    formatStudentAssignment(row, membershipByCourse, false, now)
  );
}

export async function getAssignment(user, id) {
  if (user.role === "ADMIN") {
    const assignment = await prisma.assignment.findFirst({
      where: { id, professorId: user.id },
      include: adminDetails,
    });

    if (!assignment) {
      throw missing();
    }

    return assignment;
  }

  if (user.role !== "STUDENT") {
    throw new AppError(403, "FORBIDDEN", "Permission denied");
  }

  const membershipByCourse = await loadStudentMemberships(user.id, null, true);
  const myGroupIds = [...membershipByCourse.values()].map((m) => m.groupId);

  const assignment = await prisma.assignment.findFirst({
    where: {
      id,
      ...studentVisibility(user.id),
    },
    include: {
      course: courseSummary,
      professor,
      confirmations: {
        where: { studentId: user.id },
        select: { confirmedAt: true },
      },
      groupAcknowledgments: myGroupIds.length
        ? {
            where: { groupId: { in: myGroupIds } },
            select: {
              groupId: true,
              confirmedAt: true,
              acknowledgedBy: { select: { id: true, name: true } },
            },
          }
        : false,
    },
  });

  if (!assignment) {
    throw missing();
  }

  for (const m of membershipByCourse.values()) {
    m.studentId = user.id;
  }

  return formatStudentAssignment(assignment, membershipByCourse, true, new Date());
}

export async function editAssignment(professorId, id, changes) {
  try {
    return await prisma.assignment.update({
      where: {
        id,
        professorId,
      },
      data: changes,
      include: adminDetails,
    });
  } catch (error) {
    if (error.code === "P2025") {
      throw missing();
    }

    throw error;
  }
}

export async function deleteAssignment(professorId, id) {
  return prisma.$transaction(async (tx) => {
    // Acquire assignment-level lock BEFORE counting activity so concurrent
    // confirmation/acknowledgment writes cannot be silently cascaded away.
    const locked = await lockAssignment(tx, id, professorId);
    if (!locked) {
      throw missing();
    }

    const [confirmations, groupAcks] = await Promise.all([
      tx.confirmation.count({ where: { assignmentId: id } }),
      tx.groupAcknowledgment.count({ where: { assignmentId: id } }),
    ]);

    if (confirmations > 0 || groupAcks > 0) {
      throw new AppError(
        409,
        "ASSIGNMENT_HAS_ACTIVITY",
        "Cannot delete an assignment that already has student confirmations or group acknowledgments."
      );
    }

    await tx.assignment.delete({ where: { id } });
  });
}