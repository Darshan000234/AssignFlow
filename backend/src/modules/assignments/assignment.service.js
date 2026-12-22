import { prisma } from "../../config/prisma.js";

import { AppError } from "../../utils/AppError.js";

const professor = {
  select: {
    name: true,
  },
};

const adminDetails = {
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
  new AppError(
    404,
    "ASSIGNMENT_NOT_FOUND",
    "Assignment not found"
  );

// Reused by assignment retrieval and, later,
// submission confirmation authorization.
export function studentVisibility(studentId) {
  return {
    OR: [
      {
        audience: "ALL",
      },

      {
        audience: "GROUPS",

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

function scope(user) {
  if (user.role === "ADMIN") {
    return {
      where: {
        professorId: user.id,
      },

      include: adminDetails,
    };
  }

  if (user.role === "STUDENT") {
    return {
      where: studentVisibility(user.id),

      include: {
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

  throw new AppError(
    403,
    "FORBIDDEN",
    "Permission denied"
  );
}

function formatAssignment(row) {
  const {
    confirmations,
    ...assignment
  } = row;

  if (!confirmations) {
    return assignment;
  }

  return {
    ...assignment,

    mySubmission: submissionState(
      row.dueAt,
      confirmations[0]?.confirmedAt
    ),
  };
}

export function listGroups() {
  return prisma.studyGroup.findMany({
    select: {
      id: true,
      name: true,

      _count: {
        select: {
          memberships: true,
        },
      },
    },

    orderBy: [
      {
        name: "asc",
      },
      {
        id: "asc",
      },
    ],
  });
}

export async function createAssignment(
  professorId,
  input
) {
  const { groupIds, ...fields } = input;

  try {
    return await prisma.assignment.create({
      data: {
        ...fields,

        professorId,

        // Nested writes keep assignment creation and
        // group targeting in one transaction.
        targets: {
          create: groupIds.map((groupId) => ({
            groupId,
          })),
        },
      },

      include: adminDetails,
    });

  } catch (error) {
    if (error.code === "P2003") {
      throw new AppError(
        400,
        "INVALID_GROUP",
        "One or more groups do not exist"
      );
    }

    throw error;
  }
}

export async function listAssignments(user) {
  const rows = await prisma.assignment.findMany({
    ...scope(user),

    orderBy: [
      {
        dueAt: "asc",
      },
      {
        id: "asc",
      },
    ],
  });

  return rows.map(formatAssignment);
}

export async function getAssignment(user, id) {
  const { where, include } = scope(user);

  const assignment =
    await prisma.assignment.findFirst({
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

export async function editAssignment(
  professorId,
  id,
  changes
) {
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