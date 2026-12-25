import { randomInt } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { submissionState } from "../assignments/assignment.service.js";

// Unambiguous uppercase alphabet (omits 0, O, 1, I). 32^8 ≈ 1.1 trillion codes.
const JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateJoinCode(length = 8) {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += JOIN_ALPHABET[randomInt(0, JOIN_ALPHABET.length)];
  }
  return code;
}

const percent = (completed, total) =>
  total ? Math.round((100 * completed) / total) : null;

const missingCourse = () =>
  new AppError(404, "COURSE_NOT_FOUND", "Course not found");

const codeTaken = () =>
  new AppError(409, "COURSE_CODE_TAKEN", "A course with this code already exists");

function summarizeAssignmentSlots(assignment, enrolledIds, groupMembersMap, now) {
  const counts = { CONFIRMED: 0, LATE: 0, PENDING: 0, OVERDUE: 0 };

  if (assignment.submissionType === "GROUP") {
    const ackByGroup = new Map(
      assignment.groupAcknowledgments.map((ack) => [ack.groupId, ack.confirmedAt])
    );

    for (const target of assignment.targets) {
      const state = submissionState(
        assignment.dueAt,
        ackByGroup.get(target.groupId) ?? null,
        now
      );
      counts[state.status] += 1;
    }
  } else {
    let eligibleIds = enrolledIds;
    if (assignment.audience === "GROUPS") {
      const scoped = new Set();
      for (const target of assignment.targets) {
        const members = groupMembersMap.get(target.groupId) ?? [];
        for (const studentId of members) {
          if (enrolledIds.has(studentId)) scoped.add(studentId);
        }
      }
      eligibleIds = scoped;
    }

    const confirmedByStudent = new Map(
      assignment.confirmations.map((c) => [c.studentId, c.confirmedAt])
    );

    for (const studentId of eligibleIds) {
      const state = submissionState(
        assignment.dueAt,
        confirmedByStudent.get(studentId) ?? null,
        now
      );
      counts[state.status] += 1;
    }
  }

  const total = counts.CONFIRMED + counts.LATE + counts.PENDING + counts.OVERDUE;
  const completed = counts.CONFIRMED + counts.LATE;

  return {
    total,
    completed,
    confirmed: counts.CONFIRMED,
    late: counts.LATE,
    pending: counts.PENDING,
    overdue: counts.OVERDUE,
    percent: percent(completed, total),
  };
}

function buildGroupMembersMap(enrollmentsGroups) {
  const map = new Map();
  for (const group of enrollmentsGroups) {
    map.set(
      group.id,
      group.memberships.map((m) => m.studentId)
    );
  }
  return map;
}

export async function createCourse(professorId, input) {
  const existingCode = await prisma.course.findUnique({
    where: { code: input.code },
    select: { id: true },
  });
  if (existingCode) {
    throw codeTaken();
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await prisma.course.create({
        data: {
          code: input.code,
          title: input.title,
          description: input.description,
          joinCode: generateJoinCode(),
          professorId,
        },
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          joinCode: true,
          professorId: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (error.code === "P2002") {
        const dupCode = await prisma.course.findUnique({
          where: { code: input.code },
          select: { id: true },
        });
        if (dupCode) {
          throw codeTaken();
        }
        continue;
      }
      throw error;
    }
  }

  throw new AppError(
    500,
    "JOIN_CODE_GENERATION_FAILED",
    "Could not generate a unique join code. Please retry."
  );
}

export async function listProfessorCourses(professorId) {
  return prisma.$transaction(
    async (tx) => {
      const courses = await tx.course.findMany({
        where: { professorId },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          joinCode: true,
          createdAt: true,
          updatedAt: true,
          enrollments: {
            where: { student: { role: "STUDENT" } },
            select: { studentId: true },
          },
          groups: {
            select: {
              id: true,
              memberships: {
                where: { student: { role: "STUDENT" } },
                select: { studentId: true },
              },
            },
          },
          assignments: {
            select: {
              id: true,
              dueAt: true,
              audience: true,
              submissionType: true,
              targets: { select: { groupId: true } },
              confirmations: { select: { studentId: true, confirmedAt: true } },
              groupAcknowledgments: {
                select: { groupId: true, confirmedAt: true },
              },
            },
          },
        },
      });

      const now = new Date();

      return courses.map((course) => {
        const enrolledIds = new Set(course.enrollments.map((e) => e.studentId));
        const groupMembersMap = buildGroupMembersMap(course.groups);

        const analytics = {
          confirmed: 0,
          late: 0,
          pending: 0,
          overdue: 0,
          completed: 0,
          totalSlots: 0,
          completionPercent: null,
        };

        for (const assignment of course.assignments) {
          const stats = summarizeAssignmentSlots(
            assignment,
            enrolledIds,
            groupMembersMap,
            now
          );
          analytics.confirmed += stats.confirmed;
          analytics.late += stats.late;
          analytics.pending += stats.pending;
          analytics.overdue += stats.overdue;
          analytics.completed += stats.completed;
          analytics.totalSlots += stats.total;
        }

        analytics.completionPercent = percent(
          analytics.completed,
          analytics.totalSlots
        );

        return {
          id: course.id,
          code: course.code,
          title: course.title,
          description: course.description,
          joinCode: course.joinCode,
          createdAt: course.createdAt,
          updatedAt: course.updatedAt,
          studentCount: enrolledIds.size,
          groupCount: course.groups.length,
          assignmentCount: course.assignments.length,
          analytics,
        };
      });
    },
    { isolationLevel: "RepeatableRead" }
  );
}

export async function getProfessorCourse(professorId, id) {
  return prisma.$transaction(
    async (tx) => {
      const course = await tx.course.findFirst({
        where: { id, professorId },
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          joinCode: true,
          createdAt: true,
          updatedAt: true,
          enrollments: {
            where: { student: { role: "STUDENT" } },
            orderBy: [{ student: { name: "asc" } }, { studentId: "asc" }],
            select: {
              enrolledAt: true,
              student: { select: { id: true, name: true, email: true } },
            },
          },
          groups: {
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: {
              id: true,
              name: true,
              creatorId: true,
              createdAt: true,
              creator: { select: { id: true, name: true, email: true } },
              memberships: {
                where: { student: { role: "STUDENT" } },
                orderBy: { joinedAt: "asc" },
                select: {
                  studentId: true,
                  joinedAt: true,
                  student: { select: { id: true, name: true, email: true } },
                },
              },
            },
          },
          assignments: {
            orderBy: [{ dueAt: "asc" }, { id: "asc" }],
            select: {
              id: true,
              title: true,
              description: true,
              dueAt: true,
              oneDriveUrl: true,
              audience: true,
              submissionType: true,
              createdAt: true,
              updatedAt: true,
              targets: {
                select: {
                  groupId: true,
                  group: { select: { id: true, name: true } },
                },
              },
              confirmations: { select: { studentId: true, confirmedAt: true } },
              groupAcknowledgments: {
                select: { groupId: true, confirmedAt: true },
              },
            },
          },
        },
      });

      if (!course) {
        throw missingCourse();
      }

      const now = new Date();
      const enrolledIds = new Set(course.enrollments.map((e) => e.student.id));
      const groupMembersMap = buildGroupMembersMap(course.groups);

      const assignments = course.assignments.map((assignment) => {
        const stats = summarizeAssignmentSlots(
          assignment,
          enrolledIds,
          groupMembersMap,
          now
        );

        return {
          id: assignment.id,
          title: assignment.title,
          description: assignment.description,
          dueAt: assignment.dueAt,
          oneDriveUrl: assignment.oneDriveUrl,
          audience: assignment.audience,
          submissionType: assignment.submissionType,
          createdAt: assignment.createdAt,
          updatedAt: assignment.updatedAt,
          targets: assignment.targets.map((t) => ({ group: t.group })),
          hasActivity:
            assignment.confirmations.length > 0 ||
            assignment.groupAcknowledgments.length > 0,
          stats,
        };
      });

      return {
        course: {
          id: course.id,
          code: course.code,
          title: course.title,
          description: course.description,
          joinCode: course.joinCode,
          createdAt: course.createdAt,
          updatedAt: course.updatedAt,
          studentCount: enrolledIds.size,
          groupCount: course.groups.length,
          assignmentCount: assignments.length,
        },
        students: course.enrollments.map((e) => ({
          ...e.student,
          enrolledAt: e.enrolledAt,
        })),
        groups: course.groups.map((g) => ({
          id: g.id,
          name: g.name,
          leader: g.creator,
          createdAt: g.createdAt,
          memberCount: g.memberships.length,
          members: g.memberships.map((m) => ({
            ...m.student,
            joinedAt: m.joinedAt,
            isLeader: m.studentId === g.creatorId,
          })),
        })),
        assignments,
      };
    },
    { isolationLevel: "RepeatableRead" }
  );
}

export async function editCourse(professorId, id, changes) {
  const existing = await prisma.course.findFirst({
    where: { id, professorId },
    select: { id: true, code: true },
  });
  if (!existing) {
    throw missingCourse();
  }

  if (changes.code && changes.code !== existing.code) {
    const clash = await prisma.course.findUnique({
      where: { code: changes.code },
      select: { id: true },
    });
    if (clash) {
      throw codeTaken();
    }
  }

  try {
    return await prisma.course.update({
      where: { id, professorId },
      data: changes,
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        joinCode: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  } catch (error) {
    if (error.code === "P2025") throw missingCourse();
    if (error.code === "P2002") throw codeTaken();
    throw error;
  }
}

export async function rotateJoinCode(professorId, id) {
  const existing = await prisma.course.findFirst({
    where: { id, professorId },
    select: { id: true },
  });
  if (!existing) {
    throw missingCourse();
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await prisma.course.update({
        where: { id, professorId },
        data: { joinCode: generateJoinCode() },
        select: {
          id: true,
          code: true,
          title: true,
          joinCode: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (error.code === "P2002") continue;
      if (error.code === "P2025") throw missingCourse();
      throw error;
    }
  }

  throw new AppError(
    500,
    "JOIN_CODE_GENERATION_FAILED",
    "Could not rotate join code. Please retry."
  );
}

export async function enrollStudentByEmail(professorId, id, email) {
  const course = await prisma.course.findFirst({
    where: { id, professorId },
    select: { id: true },
  });
  if (!course) {
    throw missingCourse();
  }

  const student = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!student || student.role !== "STUDENT") {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student account not found");
  }

  try {
    const enrollment = await prisma.enrollment.create({
      data: { courseId: id, studentId: student.id },
      select: { courseId: true, studentId: true, enrolledAt: true },
    });

    return {
      ...enrollment,
      student: { id: student.id, name: student.name, email: student.email },
    };
  } catch (error) {
    if (error.code === "P2002") {
      throw new AppError(
        409,
        "ALREADY_ENROLLED",
        "Student is already enrolled in this course"
      );
    }
    throw error;
  }
}

export async function joinCourseByCode(studentId, joinCode) {
  const course = await prisma.course.findUnique({
    where: { joinCode },
    select: {
      id: true,
      code: true,
      title: true,
      description: true,
      professor: { select: { name: true } },
    },
  });

  if (!course) {
    throw new AppError(
      404,
      "INVALID_JOIN_CODE",
      "No course matched that join code"
    );
  }

  try {
    const enrollment = await prisma.enrollment.create({
      data: { courseId: course.id, studentId },
      select: { enrolledAt: true },
    });

    return {
      ...course,
      enrolledAt: enrollment.enrolledAt,
    };
  } catch (error) {
    if (error.code === "P2002") {
      throw new AppError(
        409,
        "ALREADY_ENROLLED",
        "You are already enrolled in this course"
      );
    }
    throw error;
  }
}

function visibleInCourse(courseId, studentId) {
  return {
    courseId,
    OR: [
      { audience: "ALL", submissionType: "INDIVIDUAL" },
      {
        targets: {
          some: {
            group: {
              memberships: {
                some: { courseId, studentId },
              },
            },
          },
        },
      },
    ],
  };
}

function formatStudentSubmission(assignment, membership, now) {
  if (assignment.submissionType === "GROUP") {
    const ack = membership
      ? assignment.groupAcknowledgments.find(
          (row) => row.groupId === membership.groupId
        ) ?? null
      : null;

    const base = submissionState(assignment.dueAt, ack?.confirmedAt ?? null, now);
    const status = base.status === "CONFIRMED" ? "ACKNOWLEDGED" : base.status;

    return {
      status,
      confirmedAt: base.confirmedAt,
      isAcknowledged: Boolean(ack),
      acknowledgedBy: ack ? ack.acknowledgedBy : null,
      joinedAfterAcknowledgment: Boolean(
        ack && membership && membership.joinedAt > ack.confirmedAt
      ),
    };
  }

  const confirmedAt = assignment.confirmations[0]?.confirmedAt ?? null;
  const base = submissionState(assignment.dueAt, confirmedAt, now);

  return {
    ...base,
    isAcknowledged: Boolean(confirmedAt),
    acknowledgedBy: null,
    joinedAfterAcknowledgment: false,
  };
}

export async function listStudentCourses(studentId) {
  return prisma.$transaction(
    async (tx) => {
      const enrollments = await tx.enrollment.findMany({
        where: { studentId },
        orderBy: [{ course: { code: "asc" } }, { courseId: "asc" }],
        select: {
          courseId: true,
          enrolledAt: true,
          course: {
            select: {
              id: true,
              code: true,
              title: true,
              description: true,
              professor: { select: { name: true } },
            },
          },
          memberships: {
            select: {
              groupId: true,
              joinedAt: true,
              group: { select: { id: true, name: true, creatorId: true } },
            },
          },
        },
      });

      const now = new Date();
      const results = [];

      for (const enrollment of enrollments) {
        const membership = enrollment.memberships[0] ?? null;

        const assignments = await tx.assignment.findMany({
          where: visibleInCourse(enrollment.courseId, studentId),
          orderBy: [{ dueAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            dueAt: true,
            submissionType: true,
            confirmations: {
              where: { studentId },
              select: { confirmedAt: true },
            },
            groupAcknowledgments: membership
              ? {
                  where: { groupId: membership.groupId },
                  select: {
                    groupId: true,
                    confirmedAt: true,
                    acknowledgedBy: { select: { id: true, name: true } },
                  },
                }
              : false,
          },
        });

        let completedCount = 0;
        let pendingCount = 0;
        let overdueCount = 0;
        let nextDueAt = null;

        for (const assignment of assignments) {
          const state = formatStudentSubmission(assignment, membership, now);
          if (state.confirmedAt) {
            completedCount += 1;
          } else if (state.status === "OVERDUE") {
            overdueCount += 1;
          } else {
            pendingCount += 1;
            if (!nextDueAt || assignment.dueAt < nextDueAt) {
              nextDueAt = assignment.dueAt;
            }
          }
        }

        results.push({
          ...enrollment.course,
          enrolledAt: enrollment.enrolledAt,
          assignmentCount: assignments.length,
          completedCount,
          pendingCount,
          overdueCount,
          completionPercent: percent(completedCount, assignments.length),
          nextDueAt,
          myGroup: membership
            ? {
                id: membership.group.id,
                name: membership.group.name,
                isLeader: membership.group.creatorId === studentId,
              }
            : null,
        });
      }

      return results;
    },
    { isolationLevel: "RepeatableRead" }
  );
}

export async function getStudentCourse(studentId, id) {
  return prisma.$transaction(
    async (tx) => {
      const enrollment = await tx.enrollment.findUnique({
        where: { courseId_studentId: { courseId: id, studentId } },
        select: {
          enrolledAt: true,
          course: {
            select: {
              id: true,
              code: true,
              title: true,
              description: true,
              professor: { select: { name: true } },
            },
          },
          memberships: {
            select: {
              groupId: true,
              joinedAt: true,
              group: {
                select: {
                  id: true,
                  name: true,
                  creatorId: true,
                  creator: { select: { id: true, name: true, email: true } },
                  memberships: {
                    where: { student: { role: "STUDENT" } },
                    orderBy: { joinedAt: "asc" },
                    select: {
                      studentId: true,
                      joinedAt: true,
                      student: { select: { id: true, name: true, email: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!enrollment) {
        throw missingCourse();
      }

      const membership = enrollment.memberships[0] ?? null;

      const rows = await tx.assignment.findMany({
        where: visibleInCourse(id, studentId),
        orderBy: [{ dueAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          courseId: true,
          title: true,
          description: true,
          dueAt: true,
          oneDriveUrl: true,
          audience: true,
          submissionType: true,
          professor: { select: { name: true } },
          confirmations: {
            where: { studentId },
            select: { confirmedAt: true },
          },
          groupAcknowledgments: membership
            ? {
                where: { groupId: membership.groupId },
                select: {
                  groupId: true,
                  confirmedAt: true,
                  acknowledgedBy: { select: { id: true, name: true } },
                },
              }
            : false,
        },
      });

      const now = new Date();
      const assignments = rows.map(
        ({ confirmations, groupAcknowledgments, ...assignment }) => ({
          ...assignment,
          mySubmission: formatStudentSubmission(
            {
              ...assignment,
              confirmations,
              groupAcknowledgments: groupAcknowledgments || [],
            },
            membership,
            now
          ),
        })
      );

      const myGroup = membership
        ? {
            id: membership.group.id,
            name: membership.group.name,
            creatorId: membership.group.creatorId,
            leader: membership.group.creator,
            isLeader: membership.group.creatorId === studentId,
            members: membership.group.memberships.map((m) => ({
              ...m.student,
              joinedAt: m.joinedAt,
              isLeader: m.studentId === membership.group.creatorId,
            })),
          }
        : null;

      return {
        course: {
          ...enrollment.course,
          enrolledAt: enrollment.enrolledAt,
        },
        myGroup,
        assignments,
      };
    },
    { isolationLevel: "RepeatableRead" }
  );
}