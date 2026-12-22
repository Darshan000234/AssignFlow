import { prisma } from "../../config/prisma.js";

import { AppError } from "../../utils/AppError.js";

import {
  studentVisibility,
  submissionState,
} from "./assignment.service.js";

const missing = () =>
  new AppError(
    404,
    "ASSIGNMENT_NOT_FOUND",
    "Assignment not found"
  );

const percent = (n, total) =>
  total
    ? Math.round((100 * n) / total)
    : null;

function completion(confirmed, total) {
  const status =
    confirmed === 0
      ? "PENDING"
      : confirmed === total
        ? "COMPLETE"
        : "PARTIAL";

  return {
    confirmed,
    total,
    percent: percent(confirmed, total),
    status,
  };
}

export function confirmSubmission(
  studentId,
  assignmentId
) {
  return prisma.$transaction(
    async (tx) => {
      const assignment =
        await tx.assignment.findFirst({
          where: {
            id: assignmentId,

            ...studentVisibility(studentId),
          },

          select: {
            dueAt: true,
          },
        });

      if (!assignment) {
        throw missing();
      }

      const key = {
        assignmentId,
        studentId,
      };

      // Repeated requests must preserve the original
      // confirmation timestamp.
      const { count } =
        await tx.confirmation.createMany({
          data: [key],

          skipDuplicates: true,
        });

      const saved =
        await tx.confirmation.findUniqueOrThrow({
          where: {
            assignmentId_studentId: key,
          },
        });

      return {
        created: count === 1,

        confirmation: {
          ...key,

          ...submissionState(
            assignment.dueAt,
            saved.confirmedAt
          ),
        },
      };
    },

    {
      isolationLevel: "ReadCommitted",
    }
  );
}

export function assignmentReport(
  professorId,
  assignmentId
) {
  return prisma.$transaction(
    async (tx) => {
      const task = await tx.assignment.findFirst({
        where: {
          id: assignmentId,
          professorId,
        },

        select: {
          id: true,
          title: true,
          audience: true,
          dueAt: true,

          targets: {
            select: {
              groupId: true,
            },
          },
        },
      });

      if (!task) {
        throw missing();
      }

      const {
        targets,
        ...assignment
      } = task;

      const where = {
        role: "STUDENT",
      };

      // Only students belonging to targeted groups
      // should contribute to this report.
      if (task.audience === "GROUPS") {
        where.membership = {
          is: {
            groupId: {
              in: targets.map(
                (target) => target.groupId
              ),
            },
          },
        };
      }

      // Start from eligible students so students who
      // have never confirmed are still included.
      const roster = await tx.user.findMany({
        where,

        select: {
          id: true,
          name: true,
          email: true,

          membership: {
            select: {
              group: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },

          confirmations: {
            where: {
              assignmentId,
            },

            select: {
              confirmedAt: true,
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

      const now = new Date();

      const buckets = new Map();

      const ungrouped = [];

      const counts = {
        CONFIRMED: 0,
        LATE: 0,
        PENDING: 0,
        OVERDUE: 0,
      };

      for (const {
        membership,
        confirmations,
        ...student
      } of roster) {
        const state = submissionState(
          task.dueAt,
          confirmations[0]?.confirmedAt,
          now
        );

        counts[state.status]++;

        const row = {
          ...student,
          ...state,
        };

        const group = membership?.group;

        if (!group) {
          ungrouped.push(row);
          continue;
        }

        if (!buckets.has(group.id)) {
          buckets.set(group.id, {
            ...group,
            students: [],
          });
        }

        buckets
          .get(group.id)
          .students.push(row);
      }

      const groups = [...buckets.values()].map(
        (group) => {
          const confirmed = group.students.filter(
            (student) => student.confirmedAt
          ).length;

          return {
            ...group,

            ...completion(
              confirmed,
              group.students.length
            ),
          };
        }
      );

      const confirmed =
        counts.CONFIRMED + counts.LATE;

      const complete = groups.filter(
        (group) => group.status === "COMPLETE"
      ).length;

      return {
        assignment,

        summary: {
          totalStudents: roster.length,

          confirmedStudents: confirmed,

          lateStudents: counts.LATE,

          pendingStudents: counts.PENDING,

          overdueStudents: counts.OVERDUE,

          studentPercent: percent(
            confirmed,
            roster.length
          ),

          totalGroups: groups.length,

          reportedGroups: groups.filter(
            (group) => group.confirmed > 0
          ).length,

          completeGroups: complete,

          groupPercent: percent(
            complete,
            groups.length
          ),
        },

        groups,

        ungrouped,
      };
    },

    {
      isolationLevel: "RepeatableRead",
    }
  );
}

export function groupProgress(studentId) {
  return prisma.$transaction(
    async (tx) => {
      const membership =
        await tx.membership.findUnique({
          where: {
            studentId,
          },

          select: {
            group: {
              select: {
                id: true,
                name: true,

                memberships: {
                  where: {
                    student: {
                      role: "STUDENT",
                    },
                  },

                  select: {
                    studentId: true,
                  },
                },
              },
            },
          },
        });

      if (!membership) {
        return null;
      }

      const {
        memberships,
        ...group
      } = membership.group;

      const memberIds = memberships.map(
        (member) => member.studentId
      );

      const rows = await tx.assignment.findMany({
        where: studentVisibility(studentId),

        select: {
          id: true,
          title: true,
          dueAt: true,

          _count: {
            select: {
              confirmations: {
                where: {
                  studentId: {
                    in: memberIds,
                  },
                },
              },
            },
          },
        },

        orderBy: [
          {
            dueAt: "asc",
          },
          {
            id: "asc",
          },
        ],
      });

      const assignments = rows.map(
        ({ _count, ...task }) => ({
          ...task,

          ...completion(
            _count.confirmations,
            memberIds.length
          ),
        })
      );

      const complete = assignments.filter(
        (assignment) =>
          assignment.status === "COMPLETE"
      ).length;

      return {
        group,

        memberCount: memberIds.length,

        totalAssignments: assignments.length,

        reportedAssignments: assignments.filter(
          (assignment) =>
            assignment.confirmed > 0
        ).length,

        completeAssignments: complete,

        percent: percent(
          complete,
          assignments.length
        ),

        assignments,
      };
    },

    {
      isolationLevel: "RepeatableRead",
    }
  );
}