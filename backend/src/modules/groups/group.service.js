import { randomUUID } from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

const studentFields = {
  id: true,
  name: true,
  email: true,
};

// Serialize membership-related changes for the same student,
// including when the student does not yet have a membership.
async function withStudent(studentId, work) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`
      SELECT id
      FROM "User"
      WHERE id = ${studentId}::uuid
      AND role = 'STUDENT'
      FOR UPDATE
    `;

    if (!rows.length) {
      throw new AppError(
        404,
        "STUDENT_NOT_FOUND",
        "Student not found"
      );
    }

    return work(tx);
  });
}

async function requireUngrouped(tx, studentId) {
  const member = await tx.membership.findUnique({
    where: {
      studentId,
    },
  });

  if (member) {
    throw new AppError(
      409,
      "ALREADY_GROUPED",
      "Student already belongs to a group"
    );
  }
}

async function join(tx, studentId, groupId) {
  await tx.membership.create({
    data: {
      studentId,
      groupId,
    },
  });

  // Once a student joins a group, other pending
  // invitations are no longer applicable.
  await tx.invitation.updateMany({
    where: {
      studentId,
      status: "PENDING",
    },

    data: {
      status: "CANCELLED",
    },
  });
}

export function createGroup(studentId, name) {
  return withStudent(studentId, async (tx) => {
    await requireUngrouped(tx, studentId);

    const group = await tx.studyGroup.create({
      data: {
        name,
        creatorId: studentId,
      },
    });

    await join(tx, studentId, group.id);

    return group;
  });
}

export async function getMyGroup(studentId) {
  const group = await prisma.studyGroup.findFirst({
    where: {
      memberships: {
        some: {
          studentId,
        },
      },
    },

    include: {
      memberships: {
        orderBy: {
          joinedAt: "asc",
        },

        select: {
          joinedAt: true,

          student: {
            select: studentFields,
          },
        },
      },
    },
  });

  if (!group) {
    return null;
  }

  const { memberships, ...details } = group;

  return {
    ...details,

    isOwner: group.creatorId === studentId,

    members: memberships.map(
      ({ student, joinedAt }) => ({
        ...student,
        joinedAt,
      })
    ),
  };
}

export async function inviteStudent(
  ownerId,
  groupId,
  input
) {
  const group = await prisma.studyGroup.findUnique({
    where: {
      id: groupId,
    },
  });

  if (!group) {
    throw new AppError(
      404,
      "GROUP_NOT_FOUND",
      "Group not found"
    );
  }

  if (group.creatorId !== ownerId) {
    throw new AppError(
      403,
      "OWNER_ONLY",
      "Only the group owner can invite students"
    );
  }

  const target = await prisma.user.findUnique({
    where: input.email
      ? { email: input.email }
      : { id: input.studentId },

    select: {
      id: true,
      role: true,
    },
  });

  if (!target || target.role !== "STUDENT") {
    throw new AppError(
      404,
      "STUDENT_NOT_FOUND",
      "Student not found"
    );
  }

  const studentId = target.id;

  if (studentId === ownerId) {
    throw new AppError(
      400,
      "SELF_INVITE",
      "You cannot invite yourself"
    );
  }

  return withStudent(studentId, async (tx) => {
    await requireUngrouped(tx, studentId);

    const where = {
      groupId_studentId: {
        groupId,
        studentId,
      },
    };

    const previous = await tx.invitation.findUnique({
      where,
    });

    if (previous?.status === "PENDING") {
      throw new AppError(
        409,
        "INVITE_PENDING",
        "Invitation already pending"
      );
    }

    if (!previous) {
      return tx.invitation.create({
        data: {
          groupId,
          studentId,
        },
      });
    }

    // Give the renewed invitation a new ID so an old
    // browser tab cannot respond to the new invitation.
    return tx.invitation.update({
      where,

      data: {
        id: randomUUID(),
        status: "PENDING",
        createdAt: new Date(),
      },
    });
  });
}

export function listInvitations(studentId) {
  return prisma.invitation.findMany({
    where: {
      studentId,
      status: "PENDING",
    },

    orderBy: {
      createdAt: "desc",
    },

    select: {
      id: true,
      status: true,
      createdAt: true,

      group: {
        select: {
          id: true,
          name: true,

          creator: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });
}

export function respondToInvitation(
  studentId,
  id,
  action
) {
  return withStudent(studentId, async (tx) => {
    const invite = await tx.invitation.findFirst({
      where: {
        id,
        studentId,
      },
    });

    if (!invite) {
      throw new AppError(
        404,
        "INVITE_NOT_FOUND",
        "Invitation not found"
      );
    }

    if (invite.status !== "PENDING") {
      throw new AppError(
        409,
        "INVITE_CLOSED",
        "Invitation is no longer pending"
      );
    }

    const accepting = action === "ACCEPT";

    if (accepting) {
      await requireUngrouped(tx, studentId);
    }

    const updated = await tx.invitation.update({
      where: {
        id,
      },

      data: {
        status: accepting
          ? "ACCEPTED"
          : "DECLINED",
      },
    });

    if (accepting) {
      await join(
        tx,
        studentId,
        invite.groupId
      );
    }

    return updated;
  });
}