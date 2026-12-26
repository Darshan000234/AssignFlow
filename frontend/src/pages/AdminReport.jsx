import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  Clock,
  Filter,
  RefreshCw,
  TriangleAlert,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useAsyncData } from "../hooks/useAsyncData";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  CardSkeletonGrid,
  EmptyState,
  KpiCard,
  KpiGrid,
  ProgressBar,
  StatusBadge,
} from "../components/ui";
import { cn, formatDate } from "../utils/format";

function StudentRoster({ students }) {
  return (
    <ul className="divide-y divide-slate-100">
      {students.map((student) => (
        <li
          key={student.id}
          className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-medium text-ink">
                {student.name}
              </p>
              {student.isLeader && (
                <StatusBadge value="LEADER" label="Leader" />
              )}
              {student.joinedAfterAcknowledgment && (
                <StatusBadge value="LATE_JOINER" />
              )}
            </div>
            <p className="truncate text-xs text-muted">{student.email}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
            {student.confirmedAt && (
              <span className="text-xs tabular-nums text-muted">
                {student.acknowledgedBy
                  ? `By ${student.acknowledgedBy.name} · `
                  : ""}
                {formatDate(student.confirmedAt)}
              </span>
            )}
            <StatusBadge value={student.status} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AdminReport() {
  const { id } = useParams();
  const [filter, setFilter] = useState("ALL");

  const { data, error, loading, refreshing, reload } = useAsyncData(
    async (signal) => {
      const res = await api.get(
        `/admin/assignments/${id}/report?status=${filter}`,
        { signal },
      );
      return res.data.report;
    },
    [id, filter],
  );

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[
            { label: "Courses", to: "/admin" },
            { label: "Loading report…" },
          ]}
        />
        <CardSkeletonGrid count={3} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <Breadcrumbs
          items={[
            { label: "Courses", to: "/admin" },
            { label: "Report unavailable" },
          ]}
        />
        <Alert variant="error" title="Could not load report">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={reload}>
              Try again
            </Button>
          </div>
        </Alert>
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to courses
        </Link>
      </div>
    );
  }

  const { assignment, summary: s, groups, ungrouped, matchedStudents } = data;
  const resultsMatch = data.filter === filter;
  const isGroup = assignment.submissionType === "GROUP";

  const filterOptions = [
    { key: "ALL", label: "All", count: s.totalStudents },
    { key: "PENDING", label: "Pending", count: s.pendingStudents },
    isGroup
      ? {
          key: "ACKNOWLEDGED",
          label: "Acknowledged",
          count: s.acknowledgedStudents,
        }
      : {
          key: "CONFIRMED",
          label: "Confirmed",
          count: s.onTimeConfirmedStudents,
        },
    { key: "LATE", label: "Late", count: s.lateStudents },
    { key: "OVERDUE", label: "Overdue", count: s.overdueStudents },
  ];

  const activeFilterLabel =
    filterOptions.find((opt) => opt.key === filter)?.label ?? filter;

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <Breadcrumbs
          items={[
            { label: "Courses", to: "/admin" },
            {
              label: assignment.course.code,
              to: `/admin/courses/${assignment.course.id}`,
            },
            { label: assignment.title },
          ]}
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-brand">
                {assignment.course.code}
              </span>
              <span className="text-xs text-muted">
                {assignment.course.title}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {assignment.title}
            </h1>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={assignment.submissionType} />
              <StatusBadge value={assignment.audience} />
              <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted">
                <CalendarClock size={12} aria-hidden="true" />
                Due {formatDate(assignment.dueAt)}
              </span>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={reload}
            disabled={refreshing}
          >
            <RefreshCw
              size={14}
              className={refreshing ? "animate-spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="warning" title="Could not refresh report">
          {error}
        </Alert>
      )}

      {/* Unfiltered summary KPIs */}
      <KpiGrid>
        <KpiCard
          label="Completed"
          value={`${s.confirmedStudents}/${s.totalStudents}`}
          hint={
            isGroup
              ? `${s.acknowledgedStudents} on time · ${s.lateStudents} late`
              : `${s.onTimeConfirmedStudents} on time · ${s.lateStudents} late`
          }
          icon={CircleCheck}
          tone="success"
        />
        <KpiCard
          label="Pending"
          value={s.pendingStudents}
          icon={Clock}
          tone="warning"
        />
        <KpiCard
          label="Overdue"
          value={s.overdueStudents}
          icon={CircleAlert}
          tone={s.overdueStudents > 0 ? "danger" : "neutral"}
        />
        <KpiCard
          label="Late"
          value={s.lateStudents}
          hint="Counted as complete"
          icon={TriangleAlert}
          tone={s.lateStudents > 0 ? "warning" : "neutral"}
        />
      </KpiGrid>

      {/* Distinct individual coverage vs group submission slots */}
      <Card className="space-y-4">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Individual student coverage
              </span>
              <span className="tabular-nums text-muted">
                {s.confirmedStudents}/{s.totalStudents} students
              </span>
            </div>
            {s.totalStudents > 0 ? (
              <ProgressBar
                value={s.studentPercent}
                label="Student coverage"
                tone={s.studentPercent === 100 ? "success" : "brand"}
              />
            ) : (
              <p className="text-xs text-muted">No eligible students yet.</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Group submission slots
              </span>
              <span className="tabular-nums text-muted">
                {s.completeGroups}/{s.totalGroups} complete · {s.reportedGroups}{" "}
                reported
              </span>
            </div>
            {s.totalGroups > 0 ? (
              <ProgressBar
                value={s.groupPercent}
                label="Group completion"
                tone={s.groupPercent === 100 ? "success" : "brand"}
              />
            ) : (
              <p className="text-xs text-muted">
                No grouped students for this assignment.
              </p>
            )}
          </div>
        </div>

        <p className="border-t border-slate-100 pt-3 text-xs text-muted">
          {isGroup
            ? "For group tasks, one leader acknowledgment covers every current member in that group. Members who joined after acknowledgment are flagged explicitly."
            : "For individual tasks, each student records their own submission confirmation. Summary metrics always reflect the full assignment."}
        </p>
      </Card>

      {/* Status filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter submissions by status"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <Filter size={13} aria-hidden="true" />
            Status:
          </span>
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(opt.key)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-surface text-muted hover:border-brand-border hover:text-ink",
                )}
              >
                {opt.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0 text-[10px] tabular-nums",
                    active ? "bg-white/20 text-white" : "bg-canvas text-muted",
                  )}
                >
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>

        {resultsMatch && filter !== "ALL" && (
          <p className="text-xs text-muted tabular-nums">
            Showing{" "}
            <span className="font-semibold text-ink">{matchedStudents}</span>{" "}
            matching {matchedStudents === 1 ? "student" : "students"} (summary
            above is unfiltered)
          </p>
        )}
      </div>

      {/* Filtered results */}
      {!resultsMatch ? (
        error ? (
          <Button variant="secondary" size="sm" onClick={reload}>
            Retry {activeFilterLabel} results
          </Button>
        ) : (
          <p role="status" className="text-sm text-muted">
            Loading {activeFilterLabel} results…
          </p>
        )
      ) : matchedStudents === 0 ? (
        <EmptyState
          icon={Users}
          title={
            filter === "ALL"
              ? "No eligible students yet"
              : `No students match "${activeFilterLabel}"`
          }
          description={
            filter === "ALL"
              ? "Enroll students or target groups to begin tracking submissions."
              : "Summary counts above still reflect the full assignment."
          }
          action={
            filter !== "ALL" && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setFilter("ALL")}
              >
                Show all students
              </Button>
            )
          }
        />
      ) : (
        <div
          className={cn(
            "space-y-4 transition-opacity duration-150",
            refreshing && "opacity-70",
          )}
        >
          {groups.map((group) => {
            const allMembersOverdue =
              !isGroup &&
              group.confirmed === 0 &&
              group.total > 0 &&
              group.students.length === group.total &&
              group.students.every((student) => student.status === "OVERDUE");
            const groupBadgeValue =
              isGroup && group.acknowledgmentStatus
                ? group.acknowledgmentStatus
                : allMembersOverdue
                  ? "OVERDUE"
                  : group.status;

            return (
              <Card key={group.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-ink">
                        {group.name}
                      </h2>
                      <span className="text-xs tabular-nums text-muted">
                        {group.confirmed}/{group.total} completed
                      </span>
                      {filter !== "ALL" && group.matchedCount != null && (
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium tabular-nums text-brand">
                          {group.matchedCount} of {group.total} shown
                        </span>
                      )}
                    </div>

                    {isGroup &&
                      group.acknowledgedAt &&
                      group.acknowledgedBy && (
                        <p className="text-xs text-muted tabular-nums">
                          Acknowledged by{" "}
                          <span className="font-semibold text-ink">
                            {group.acknowledgedBy.name}
                          </span>{" "}
                          on {formatDate(group.acknowledgedAt)}
                        </p>
                      )}
                  </div>

                  <StatusBadge value={groupBadgeValue} />
                </div>

                <ProgressBar
                  value={group.percent}
                  label={`${group.name} completion`}
                  tone={
                    group.acknowledgmentStatus === "LATE"
                      ? "warning"
                      : group.status === "COMPLETE"
                        ? "success"
                        : "brand"
                  }
                />

                <div className="border-t border-slate-100">
                  <StudentRoster students={group.students} />
                </div>
              </Card>
            );
          })}

          {ungrouped.length > 0 && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">
                  Ungrouped students
                </h2>
                <span className="text-xs tabular-nums text-muted">
                  {ungrouped.length}{" "}
                  {ungrouped.length === 1 ? "student" : "students"}
                </span>
              </div>
              <div className="border-t border-slate-100">
                <StudentRoster students={ungrouped} />
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
