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

function scope(user, courseId = null) {
  if (user.role === "ADMIN") {
    return {
      where: {
        professorId: user.id,
        ...(courseId ? { courseId } : {}),
      },
      include: adminDetails,
    };
  }

  if (user.role === "STUDENT") {
    return {
      where: studentVisibility(user.id, courseId),
      include: {
        course: courseSummary,
        professor,
        confirmations: {
          where: {
            studentId: user.id,
          },
          select: {
            confirmedAt: true,
          },
        },
      },
    };
  }

  throw new AppError(403, "FORBIDDEN", "Permission denied");
}

function formatAssignment(row) {
  const { confirmations, ...assignment } = row;

  if (!confirmations) {
    return assignment;
  }

  return {
    ...assignment,
    mySubmission: submissionState(row.dueAt, confirmations[0]?.confirmedAt),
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
  const rows = await prisma.assignment.findMany({
    ...scope(user, courseId),
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
  });

  return rows.map(formatAssignment);
}

export async function getAssignment(user, id) {
  const { where, include } = scope(user);

  const assignment = await prisma.assignment.findFirst({
    where: {
      id,
      ...where,
    },
    include,
  });

  if (!assignment) {
    throw missing();
  }

  return formatAssignment(assignment);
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
    const task = await tx.assignment.findFirst({
      where: {
        id,
        professorId,
      },
      select: { id: true },
    });

    if (!task) {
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