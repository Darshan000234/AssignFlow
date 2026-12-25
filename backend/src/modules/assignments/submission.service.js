import { prisma } from "../../config/prisma.js";

import { AppError } from "../../utils/AppError.js";

import {
  lockAssignment,
  studentVisibility,
  submissionState,
} from "./assignment.service.js";

const missing = () =>
  new AppError(404, "ASSIGNMENT_NOT_FOUND", "Assignment not found");

const missingCourse = () =>
  new AppError(404, "COURSE_NOT_FOUND", "Course not found");

const percent = (n, total) => (total ? Math.round((100 * n) / total) : null);

function completion(confirmed, total) {
  const status =
    confirmed === 0 ? "PENDING" : confirmed === total ? "COMPLETE" : "PARTIAL";

  return {
    confirmed,
    total,
    percent: percent(confirmed, total),
    status,
  };
}

export function confirmSubmission(studentId, assignmentId) {
  return prisma.$transaction(
    async (tx) => {
      // Acquire the same assignment-level FOR UPDATE lock as deleteAssignment
      // so concurrent delete vs confirm/ack can never silently drop student work.
      const locked = await lockAssignment(tx, assignmentId);
      if (!locked) {
        throw missing();
      }

      const assignment = await tx.assignment.findFirst({
        where: {
          id: assignmentId,
          ...studentVisibility(studentId),
        },
        select: {
          id: true,
          courseId: true,
          dueAt: true,
          submissionType: true,
        },
      });

      if (!assignment) {
        throw missing();
      }

      if (assignment.submissionType === "GROUP") {
        const membership = await tx.membership.findUnique({
          where: {
            courseId_studentId: {
              courseId: assignment.courseId,
              studentId,
            },
          },
          select: {
            groupId: true,
            joinedAt: true,
            group: {
              select: {
                id: true,
                name: true,
                creatorId: true,
                creator: { select: { id: true, name: true } },
              },
            },
          },
        });

        if (!membership) {
          throw missing();
        }

        const targeted = await tx.assignmentGroup.findUnique({
          where: {
            assignmentId_groupId: {
              assignmentId,
              groupId: membership.groupId,
            },
          },
          select: { groupId: true },
        });

        if (!targeted) {
          throw missing();
        }

        if (membership.group.creatorId !== studentId) {
          throw new AppError(
            403,
            "LEADER_ONLY",
            `Only your group leader (${membership.group.creator.name}) can acknowledge this submission.`,
          );
        }

        // Single source of truth: no fake individual Confirmation rows.
        const { count } = await tx.groupAcknowledgment.createMany({
          data: [
            {
              assignmentId,
              groupId: membership.groupId,
              acknowledgedById: studentId,
            },
          ],
          skipDuplicates: true,
        });

        const saved = await tx.groupAcknowledgment.findUniqueOrThrow({
          where: {
            assignmentId_groupId: {
              assignmentId,
              groupId: membership.groupId,
            },
          },
          select: {
            assignmentId: true,
            groupId: true,
            confirmedAt: true,
            acknowledgedBy: { select: { id: true, name: true } },
          },
        });

        const base = submissionState(assignment.dueAt, saved.confirmedAt);
        const status =
          base.status === "CONFIRMED" ? "ACKNOWLEDGED" : base.status;

        return {
          created: count === 1,
          confirmation: {
            assignmentId,
            groupId: saved.groupId,
            status,
            confirmedAt: saved.confirmedAt,
            isAcknowledged: true,
            acknowledgedBy: saved.acknowledgedBy,
            joinedAfterAcknowledgment: membership.joinedAt > saved.confirmedAt,
          },
        };
      }

      const key = {
        assignmentId,
        studentId,
      };

      // Repeated requests preserve the original confirmation timestamp.
      const { count } = await tx.confirmation.createMany({
        data: [key],
        skipDuplicates: true,
      });

      const saved = await tx.confirmation.findUniqueOrThrow({
        where: {
          assignmentId_studentId: key,
        },
      });

      return {
        created: count === 1,
        confirmation: {
          ...key,
          ...submissionState(assignment.dueAt, saved.confirmedAt),
          isAcknowledged: true,
          acknowledgedBy: null,
          joinedAfterAcknowledgment: false,
        },
      };
    },
    { isolationLevel: "ReadCommitted" },
  );
}

export function assignmentReport(
  professorId,
  assignmentId,
  statusFilter = "ALL",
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
          courseId: true,
          title: true,
          audience: true,
          submissionType: true,
          dueAt: true,
          course: { select: { id: true, code: true, title: true } },
          targets: { select: { groupId: true } },
          groupAcknowledgments: {
            select: {
              groupId: true,
              confirmedAt: true,
              acknowledgedBy: { select: { id: true, name: true, email: true } },
            },
          },
        },
      });

      if (!task) {
        throw missing();
      }

      const { targets, groupAcknowledgments, ...assignment } = task;
      const targetGroupIds = targets.map((t) => t.groupId);
      const ackByGroup = new Map(
        groupAcknowledgments.map((ack) => [ack.groupId, ack]),
      );

      const where = {
        role: "STUDENT",
        enrollments: {
          some: { courseId: task.courseId },
        },
      };

      if (task.audience === "GROUPS") {
        where.memberships = {
          some: {
            courseId: task.courseId,
            groupId: { in: targetGroupIds },
          },
        };
      }

      const roster = await tx.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          memberships: {
            where: { courseId: task.courseId },
            select: {
              joinedAt: true,
              group: {
                select: {
                  id: true,
                  name: true,
                  creatorId: true,
                },
              },
            },
          },
          confirmations: {
            where: { assignmentId },
            select: { confirmedAt: true },
          },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });

      const now = new Date();
      const buckets = new Map();
      const ungrouped = [];

      const counts = {
        CONFIRMED: 0,
        ACKNOWLEDGED: 0,
        LATE: 0,
        PENDING: 0,
        OVERDUE: 0,
      };

      for (const { memberships, confirmations, ...student } of roster) {
        const membership = memberships[0] ?? null;
        const group = membership?.group ?? null;

        let state;
        let acknowledgedBy = null;
        let joinedAfterAcknowledgment = false;

        if (task.submissionType === "GROUP") {
          const ack = group ? (ackByGroup.get(group.id) ?? null) : null;
          const base = submissionState(
            task.dueAt,
            ack?.confirmedAt ?? null,
            now,
          );
          const status =
            base.status === "CONFIRMED" ? "ACKNOWLEDGED" : base.status;
          state = { status, confirmedAt: base.confirmedAt };
          acknowledgedBy = ack?.acknowledgedBy ?? null;
          joinedAfterAcknowledgment = Boolean(
            ack && membership && membership.joinedAt > ack.confirmedAt,
          );
        } else {
          state = submissionState(
            task.dueAt,
            confirmations[0]?.confirmedAt,
            now,
          );
        }

        counts[state.status] += 1;

        const row = {
          ...student,
          ...state,
          isLeader: group ? student.id === group.creatorId : false,
          acknowledgedBy,
          joinedAfterAcknowledgment,
        };

        if (!group) {
          ungrouped.push(row);
          continue;
        }

        if (!buckets.has(group.id)) {
          const ack = ackByGroup.get(group.id) ?? null;
          buckets.set(group.id, {
            id: group.id,
            name: group.name,
            creatorId: group.creatorId,
            acknowledgedBy: ack?.acknowledgedBy ?? null,
            acknowledgedAt: ack?.confirmedAt ?? null,
            students: [],
          });
        }

        buckets.get(group.id).students.push(row);
      }

      const groups = [...buckets.values()].map((group) => {
        const confirmed = group.students.filter((s) => s.confirmedAt).length;
        const groupBase =
          task.submissionType === "GROUP"
            ? submissionState(task.dueAt, group.acknowledgedAt, now)
            : null;

        return {
          ...group,
          ...completion(confirmed, group.students.length),
          acknowledgmentStatus: groupBase
            ? groupBase.status === "CONFIRMED"
              ? "ACKNOWLEDGED"
              : groupBase.status
            : null,
        };
      });

      const confirmedStudents =
        counts.CONFIRMED + counts.ACKNOWLEDGED + counts.LATE;
      const completeGroups = groups.filter(
        (group) => group.status === "COMPLETE",
      ).length;

      const matches = (student) =>
        statusFilter === "ALL" || student.status === statusFilter;

      // Preserve each group's true unfiltered progress while narrowing displayed rows.
      const filteredGroups =
        statusFilter === "ALL"
          ? groups
          : groups
              .map((group) => {
                const students = group.students.filter(matches);
                return students.length
                  ? { ...group, students, matchedCount: students.length }
                  : null;
              })
              .filter(Boolean);

      const filteredUngrouped =
        statusFilter === "ALL" ? ungrouped : ungrouped.filter(matches);

      const matchedStudents =
        filteredGroups.reduce((sum, g) => sum + g.students.length, 0) +
        filteredUngrouped.length;

      return {
        assignment,
        filter: statusFilter,
        matchedStudents,
        summary: {
          totalStudents: roster.length,
          confirmedStudents,
          onTimeConfirmedStudents: counts.CONFIRMED,
          acknowledgedStudents: counts.ACKNOWLEDGED,
          lateStudents: counts.LATE,
          pendingStudents: counts.PENDING,
          overdueStudents: counts.OVERDUE,
          studentPercent: percent(confirmedStudents, roster.length),
          totalGroups: groups.length,
          reportedGroups: groups.filter((group) => group.confirmed > 0).length,
          completeGroups,
          groupPercent: percent(completeGroups, groups.length),
        },
        groups: filteredGroups,
        ungrouped: filteredUngrouped,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export function groupProgress(studentId, courseId) {
  return prisma.$transaction(
    async (tx) => {
      const enrollment = await tx.enrollment.findUnique({
        where: {
          courseId_studentId: { courseId, studentId },
        },
        select: { courseId: true },
      });

      if (!enrollment) {
        throw missingCourse();
      }

      const membership = await tx.membership.findUnique({
        where: {
          courseId_studentId: { courseId, studentId },
        },
        select: {
          groupId: true,
          joinedAt: true,
          group: {
            select: {
              id: true,
              name: true,
              creatorId: true,
              memberships: {
                where: { student: { role: "STUDENT" } },
                select: { studentId: true },
              },
            },
          },
        },
      });

      if (!membership) {
        return null;
      }

      const { memberships, ...group } = membership.group;
      const memberIds = memberships.map((m) => m.studentId);

      const rows = await tx.assignment.findMany({
        where: studentVisibility(studentId, courseId),
        select: {
          id: true,
          title: true,
          dueAt: true,
          submissionType: true,
          confirmations: {
            where: { studentId: { in: memberIds } },
            select: { studentId: true },
          },
          groupAcknowledgments: {
            where: { groupId: group.id },
            select: {
              confirmedAt: true,
              acknowledgedBy: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ dueAt: "asc" }, { id: "asc" }],
      });

      const assignments = rows.map(
        ({ confirmations, groupAcknowledgments, ...task }) => {
          if (task.submissionType === "GROUP") {
            const ack = groupAcknowledgments[0] ?? null;
            const confirmedCount = ack ? memberIds.length : 0;
            const base = submissionState(task.dueAt, ack?.confirmedAt ?? null);
            return {
              ...task,
              ...completion(confirmedCount, memberIds.length),
              isAcknowledged: Boolean(ack),
              acknowledgedBy: ack?.acknowledgedBy ?? null,
              isLate: base.status === "LATE",
            };
          }

          return {
            ...task,
            ...completion(confirmations.length, memberIds.length),
            isAcknowledged:
              confirmations.length === memberIds.length && memberIds.length > 0,
            acknowledgedBy: null,
            isLate: false,
          };
        },
      );

      const complete = assignments.filter(
        (a) => a.status === "COMPLETE",
      ).length;

      return {
        group: {
          id: group.id,
          name: group.name,
          creatorId: group.creatorId,
          isLeader: group.creatorId === studentId,
        },
        memberCount: memberIds.length,
        totalAssignments: assignments.length,
        reportedAssignments: assignments.filter((a) => a.confirmed > 0).length,
        completeAssignments: complete,
        percent: percent(complete, assignments.length),
        assignments,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
