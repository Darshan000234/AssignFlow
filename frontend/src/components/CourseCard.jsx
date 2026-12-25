import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarClock,
  CircleAlert,
  Crown,
  FileText,
  Users,
} from "lucide-react";
import { ProgressBar, StackedProgressBar } from "./ui";
import { cn, formatRelativeDeadline } from "../utils/format";

export function StudentCourseCard({ course }) {
  const hasOverdue = course.overdueCount > 0;

  return (
    <Link
      to={`/student/courses/${course.id}`}
      className="group flex h-full flex-col rounded-xl border border-line bg-surface p-5 shadow-2xs transition-all duration-150 hover:border-brand-border hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center rounded-md bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-brand">
          {course.code}
        </span>

        {hasOverdue && (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger-ink">
            <CircleAlert size={11} aria-hidden="true" />
            {course.overdueCount} overdue
          </span>
        )}
      </div>

      <div className="mt-3 space-y-1">
        <h2 className="text-base font-semibold leading-snug text-ink transition-colors group-hover:text-brand">
          {course.title}
        </h2>
        <p className="text-xs text-muted">{course.professor.name}</p>
      </div>

      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>Progress</span>
          <span className="tabular-nums font-medium text-ink">
            {course.completedCount}/{course.assignmentCount} done
          </span>
        </div>
        <ProgressBar
          value={course.completionPercent}
          label={`${course.code} completion`}
        />
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-muted">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          {course.myGroup ? (
            <>
              {course.myGroup.isLeader ? (
                <Crown
                  size={13}
                  className="shrink-0 text-brand"
                  aria-hidden="true"
                />
              ) : (
                <Users size={13} className="shrink-0" aria-hidden="true" />
              )}
              <span className="truncate font-medium text-ink">
                {course.myGroup.name}
              </span>
            </>
          ) : (
            <>
              <Users size={13} className="shrink-0" aria-hidden="true" />
              <span>No group yet</span>
            </>
          )}
        </span>

        {course.nextDueAt ? (
          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums text-muted">
            <CalendarClock size={12} aria-hidden="true" />
            {formatRelativeDeadline(course.nextDueAt)}
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-brand">
            Open
            <ArrowRight
              size={13}
              className="transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        )}
      </div>
    </Link>
  );
}

export function ProfessorCourseCard({ course }) {
  const { analytics } = course;

  return (
    <Link
      to={`/admin/courses/${course.id}`}
      className="group flex h-full flex-col rounded-xl border border-line bg-surface p-5 shadow-2xs transition-all duration-150 hover:border-brand-border hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center rounded-md bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-brand">
          {course.code}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted">
          <Users size={11} aria-hidden="true" />
          {course.studentCount}{" "}
          {course.studentCount === 1 ? "student" : "students"}
        </span>
      </div>

      <div className="mt-3 space-y-1">
        <h2 className="text-base font-semibold leading-snug text-ink transition-colors group-hover:text-brand">
          {course.title}
        </h2>
        {course.description && (
          <p className="line-clamp-2 text-xs leading-5 text-muted">
            {course.description}
          </p>
        )}
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
          <span>Submission status</span>
          <span className="tabular-nums font-semibold text-ink">
            {analytics.completionPercent == null
              ? "—"
              : `${analytics.completionPercent}%`}
          </span>
        </div>
        <StackedProgressBar
          confirmed={analytics.confirmed}
          late={analytics.late}
          pending={analytics.pending}
          overdue={analytics.overdue}
        />
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-muted">
        <div className="flex items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <FileText size={12} aria-hidden="true" />
            {course.assignmentCount}{" "}
            {course.assignmentCount === 1 ? "task" : "tasks"}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users size={12} aria-hidden="true" />
            {course.groupCount} {course.groupCount === 1 ? "group" : "groups"}
          </span>
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-1 font-medium text-brand"
          )}
        >
          Manage
          <ArrowRight
            size={13}
            className="transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </div>
    </Link>
  );
}