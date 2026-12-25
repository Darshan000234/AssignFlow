import { randomUUID } from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

const studentFields = {
  id: true,
  name: true,
  email: true,
};

const courseSummary = {
  id: true,
  code: true,
  title: true,
};

const missingCourse = () =>
  new AppError(404, "COURSE_NOT_FOUND", "Course not found");

// Serialize membership-related changes for the same student,
// including when the student does not yet have a membership in this course.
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
      throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found");
    }

    return work(tx);
  });
}

async function requireEnrolled(tx, courseId, studentId, error = null) {
  const enrollment = await tx.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId },
    },
    select: { courseId: true },
  });

  if (!enrollment) {
    throw error ?? missingCourse();
  }
}

async function requireUngrouped(tx, courseId, studentId) {
  const member = await tx.membership.findUnique({
    where: {
      courseId_studentId: { courseId, studentId },
    },
    select: { groupId: true },
  });

  if (member) {
    throw new AppError(
      409,
      "ALREADY_GROUPED",
      "Student already belongs to a group in this course"
    );
  }
}

async function join(tx, courseId, studentId, groupId) {
  await tx.membership.create({
    data: {
      courseId,
      studentId,
      groupId,
    },
  });

  // Cancel competing PENDING invitations ONLY within the same course.
  const courseGroups = await tx.studyGroup.findMany({
    where: { courseId },
    select: { id: true },
  });

  await tx.invitation.updateMany({
    where: {
      studentId,
      status: "PENDING",
      groupId: { in: courseGroups.map((g) => g.id) },
    },
    data: {
      status: "CANCELLED",
    },
  });
}

export function createGroup(studentId, courseId, name) {
  return withStudent(studentId, async (tx) => {
    await requireEnrolled(tx, courseId, studentId);
    await requireUngrouped(tx, courseId, studentId);

    const group = await tx.studyGroup.create({
      data: {
        courseId,
        name,
        creatorId: studentId,
      },
    });

    await join(tx, courseId, studentId, group.id);

    return group;
  });
}

export async function getMyGroup(studentId, courseId) {
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId },
    },
    select: { courseId: true },
  });

  if (!enrollment) {
    throw missingCourse();
  }

  const group = await prisma.studyGroup.findFirst({
    where: {
      courseId,
      memberships: {
        some: {
          courseId,
          studentId,
        },
      },
    },
    include: {
      creator: {
        select: studentFields,
      },
      course: {
        select: courseSummary,
      },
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

  const { memberships, creator, ...details } = group;
  const isLeader = group.creatorId === studentId;

  return {
    ...details,
    leader: creator,
    isLeader,
    isOwner: isLeader,
    members: memberships.map(({ student, joinedAt }) => ({
      ...student,
      joinedAt,
      isLeader: student.id === group.creatorId,
    })),
  };
}

export async function inviteStudent(leaderId, groupId, input) {
  const group = await prisma.studyGroup.findUnique({
    where: { id: groupId },
    select: { id: true, courseId: true, creatorId: true },
  });

  if (!group) {
    throw new AppError(404, "GROUP_NOT_FOUND", "Group not found");
  }

  if (group.creatorId !== leaderId) {
    throw new AppError(
      403,
      "LEADER_ONLY",
      "Only the group leader can invite students"
    );
  }

  const target = await prisma.user.findUnique({
    where: input.email ? { email: input.email } : { id: input.studentId },
    select: { id: true, role: true },
  });

  if (!target || target.role !== "STUDENT") {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found");
  }

  const studentId = target.id;

  if (studentId === leaderId) {
    throw new AppError(400, "SELF_INVITE", "You cannot invite yourself");
  }

  return withStudent(studentId, async (tx) => {
    // Re-check enrollment strictly inside the student lock.
    await requireEnrolled(
      tx,
      group.courseId,
      studentId,
      new AppError(
        400,
        "STUDENT_NOT_ENROLLED",
        "Student is not enrolled in this course"
      )
    );

    await requireUngrouped(tx, group.courseId, studentId);

    const where = {
      groupId_studentId: {
        groupId,
        studentId,
      },
    };

    const previous = await tx.invitation.findUnique({ where });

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

    // Rotate ID so stale browser tabs cannot respond to a renewed invitation.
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
          courseId: true,
          course: {
            select: courseSummary,
          },
          creator: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });
}

export function respondToInvitation(studentId, id, action) {
  return withStudent(studentId, async (tx) => {
    const invite = await tx.invitation.findFirst({
      where: {
        id,
        studentId,
      },
      include: {
        group: {
          select: {
            courseId: true,
          },
        },
      },
    });

    if (!invite) {
      throw new AppError(404, "INVITE_NOT_FOUND", "Invitation not found");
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
      await requireEnrolled(
        tx,
        invite.group.courseId,
        studentId,
        new AppError(
          403,
          "NOT_ENROLLED",
          "You must be enrolled in this course to join the group"
        )
      );
      await requireUngrouped(tx, invite.group.courseId, studentId);
    }

    const updated = await tx.invitation.update({
      where: { id },
      data: {
        status: accepting ? "ACCEPTED" : "DECLINED",
      },
    });

    if (accepting) {
      await join(tx, invite.group.courseId, studentId, invite.groupId);
    }

    return updated;
  });
}