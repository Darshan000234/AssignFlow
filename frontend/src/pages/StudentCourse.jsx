import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarClock,
  FileText,
  Mail,
  RefreshCw,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useAction } from "../hooks/useAction";
import { useAsyncData } from "../hooks/useAsyncData";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  CardSkeletonGrid,
  EmptyState,
  Field,
  ProgressBar,
  StatusBadge,
  inputClass,
  useToast,
} from "../components/ui";
import {
  cn,
  formatDate,
  formatRelativeDeadline,
  formatShortDate,
} from "../utils/format";

const FILTERS = ["ALL", "PENDING", "COMPLETED", "OVERDUE"];

function matchesFilter(assignment, filter) {
  const status = assignment.mySubmission.status;
  if (filter === "ALL") return true;
  if (filter === "COMPLETED")
    return Boolean(assignment.mySubmission.confirmedAt);
  if (filter === "PENDING") return status === "PENDING";
  if (filter === "OVERDUE") return status === "OVERDUE";
  return true;
}

function GroupPanel({ course, myGroup, progress, invitations, reload }) {
  const { notify } = useToast();
  const { run, busy, error, setError } = useAction();
  const [entry, setEntry] = useState("");

  const courseInvites = invitations.filter(
    (inv) => inv.group.courseId === course.id,
  );

  function handleCreateGroup(e) {
    e.preventDefault();
    const trimmed = entry.trim();
    if (trimmed.length < 2 || trimmed.length > 100) {
      setError("Enter a group name of 2–100 characters.");
      return;
    }

    run(async () => {
      await api.post(`/courses/${course.id}/groups`, { name: trimmed });
      setEntry("");
      notify(`Created group "${trimmed}" in ${course.code}`);
      reload();
    });
  }

  function handleInvite(e) {
    e.preventDefault();
    const trimmed = entry.trim();
    if (!trimmed) {
      setError("Enter an enrolled classmate's email or Student ID.");
      return;
    }

    const payload = trimmed.includes("@")
      ? { email: trimmed }
      : { studentId: trimmed };

    run(async () => {
      await api.post(`/groups/${myGroup.id}/invitations`, payload);
      setEntry("");
      notify("Invitation sent.");
      reload();
    });
  }

  function respondInvite(invitation, action) {
    run(async () => {
      await api.patch(`/invitations/${invitation.id}`, { action });
      notify(
        action === "ACCEPT"
          ? `Joined ${invitation.group.name}`
          : "Invitation declined.",
      );
      reload();
    });
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Users
                size={17}
                className="shrink-0 text-brand"
                aria-hidden="true"
              />
              <span className="truncate">
                {myGroup ? myGroup.name : "Course group"}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {myGroup
                ? `${myGroup.members.length} ${myGroup.members.length === 1 ? "member" : "members"} in ${course.code}`
                : `You are not in a group for ${course.code} yet.`}
            </p>
          </div>
          {myGroup && (
            <StatusBadge value={myGroup.isLeader ? "LEADER" : "MEMBER"} />
          )}
        </div>

        {progress && (
          <div className="space-y-2 rounded-lg border border-line bg-canvas p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">Group completion</span>
              <span className="tabular-nums text-muted">
                {progress.completeAssignments}/{progress.totalAssignments} tasks
              </span>
            </div>
            <ProgressBar
              value={progress.percent}
              label={`${myGroup.name} progress`}
            />
          </div>
        )}

        {myGroup ? (
          <>
            <ul className="divide-y divide-slate-100">
              {myGroup.members.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {member.name}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {member.email}
                    </p>
                    <p className="text-[11px] text-muted">
                      Joined {formatShortDate(member.joinedAt)}
                    </p>
                  </div>
                  {member.isLeader && (
                    <StatusBadge value="LEADER" label="Leader" />
                  )}
                </li>
              ))}
            </ul>

            {myGroup.isLeader ? (
              <form
                onSubmit={handleInvite}
                noValidate
                className="space-y-3 border-t border-line pt-4"
              >
                <Field
                  label="Invite classmate"
                  htmlFor="invite-entry"
                  hint="Use an enrolled student's email or Student ID."
                >
                  <input
                    id="invite-entry"
                    type="text"
                    placeholder="ravi@assignflow.example or UUID"
                    value={entry}
                    onChange={(e) => {
                      setEntry(e.target.value);
                      if (error) setError("");
                    }}
                    disabled={busy}
                    className={inputClass(Boolean(error))}
                  />
                </Field>
                {error && <Alert variant="error">{error}</Alert>}
                <Button
                  type="submit"
                  size="sm"
                  loading={busy}
                  className="w-full"
                >
                  <UserPlus size={14} aria-hidden="true" />
                  {busy ? "Sending…" : "Send invitation"}
                </Button>
              </form>
            ) : (
              <Alert variant="info" className="text-xs">
                Only your group leader (
                <span className="font-semibold">{myGroup.leader.name}</span>)
                can invite classmates or acknowledge group submissions.
              </Alert>
            )}
          </>
        ) : (
          <form onSubmit={handleCreateGroup} noValidate className="space-y-3">
            <Field
              label="Create a new group"
              htmlFor="new-group-name"
              hint={`Creating a group makes you the Group Leader for ${course.code} and cancels pending invites for this course only.`}
            >
              <input
                id="new-group-name"
                type="text"
                maxLength={100}
                placeholder="e.g., Schema Builders"
                value={entry}
                onChange={(e) => {
                  setEntry(e.target.value);
                  if (error) setError("");
                }}
                disabled={busy}
                className={inputClass(Boolean(error))}
              />
            </Field>
            {error && <Alert variant="error">{error}</Alert>}
            <Button type="submit" size="sm" loading={busy} className="w-full">
              {busy ? "Creating…" : "Create group"}
            </Button>
          </form>
        )}
      </Card>

      {!myGroup && courseInvites.length > 0 && (
        <Card className="space-y-3 border-brand-border bg-brand-soft/40 p-4">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand">
            <Mail size={14} aria-hidden="true" />
            Invitations for {course.code}
          </h3>
          {courseInvites.map((inv) => (
            <div
              key={inv.id}
              className="space-y-2.5 rounded-lg border border-line bg-surface p-3"
            >
              <div>
                <p className="text-sm font-semibold text-ink">
                  {inv.group.name}
                </p>
                <p className="text-xs text-muted">
                  From {inv.group.creator.name}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => respondInvite(inv, "DECLINE")}
                  className="flex-1"
                >
                  Decline
                </Button>
                <Button
                  size="sm"
                  loading={busy}
                  onClick={() => respondInvite(inv, "ACCEPT")}
                  className="flex-1"
                >
                  Accept
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

export function StudentCourse() {
  const { courseId } = useParams();
  const [filter, setFilter] = useState("ALL");
  const [mobileTab, setMobileTab] = useState("assignments");

  const { data, error, loading, refreshing, reload } = useAsyncData(
    async (signal) => {
      const [courseRes, progressRes, invitesRes] = await Promise.all([
        api.get(`/courses/${courseId}`, { signal }),
        api.get(`/courses/${courseId}/groups/me/progress`, { signal }),
        api.get("/invitations", { signal }),
      ]);
      return {
        ...courseRes.data,
        progress: progressRes.data.progress,
        invitations: invitesRes.data.invitations,
      };
    },
    [courseId],
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[{ label: "Courses", to: "/student" }, { label: "Loading…" }]}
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
            { label: "Courses", to: "/student" },
            { label: "Unavailable" },
          ]}
        />
        <Alert variant="error" title="Could not open course">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={reload}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  const { course, myGroup, assignments, progress, invitations } = data;
  const visible = assignments.filter((a) => matchesFilter(a, filter));

  const filterCounts = {
    ALL: assignments.length,
    PENDING: assignments.filter((a) => matchesFilter(a, "PENDING")).length,
    COMPLETED: assignments.filter((a) => matchesFilter(a, "COMPLETED")).length,
    OVERDUE: assignments.filter((a) => matchesFilter(a, "OVERDUE")).length,
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <Breadcrumbs
          items={[{ label: "Courses", to: "/student" }, { label: course.code }]}
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-brand">
                {course.code}
              </span>
              <span className="text-xs text-muted">
                {course.professor.name}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {course.title}
            </h1>
            {course.description && (
              <p className="max-w-2xl text-sm text-muted">
                {course.description}
              </p>
            )}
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

      {/* Mobile tab switcher */}
      <div
        role="tablist"
        aria-label="Course sections"
        className="flex gap-1 rounded-lg border border-line bg-surface p-1 lg:hidden"
      >
        {[
          { id: "assignments", label: `Assignments (${assignments.length})` },
          { id: "group", label: myGroup ? myGroup.name : "My Group" },
        ].map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={mobileTab === tab.id}
            onClick={() => setMobileTab(tab.id)}
            className={cn(
              "flex-1 cursor-pointer rounded-md px-3 py-2 text-xs font-semibold transition-colors",
              mobileTab === tab.id
                ? "bg-brand-soft text-brand"
                : "text-muted hover:text-ink",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        {/* Assignments column */}
        <section
          aria-label="Course assignments"
          className={cn(
            "min-w-0 space-y-4",
            mobileTab !== "assignments" && "hidden lg:block",
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.map((key) => {
              const active = filter === key;
              const label =
                key === "ALL"
                  ? "All"
                  : key === "COMPLETED"
                    ? "Completed"
                    : key === "PENDING"
                      ? "Pending"
                      : "Overdue";
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-surface text-muted hover:border-brand-border hover:text-ink",
                  )}
                >
                  {label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0 text-[10px] tabular-nums",
                      active
                        ? "bg-white/20 text-white"
                        : "bg-canvas text-muted",
                    )}
                  >
                    {filterCounts[key]}
                  </span>
                </button>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={
                assignments.length === 0
                  ? "No assignments posted yet"
                  : `No ${filter.toLowerCase()} assignments`
              }
              description={
                assignments.length === 0
                  ? "Assignments published by your professor will appear here."
                  : "Try switching status filters to view other coursework."
              }
            />
          ) : (
            <div className="space-y-3">
              {visible.map((assignment) => {
                const sub = assignment.mySubmission;
                const isGroup = assignment.submissionType === "GROUP";
                return (
                  <Link
                    key={assignment.id}
                    to={`/student/assignments/${assignment.id}`}
                    className="group block rounded-xl border border-line bg-surface p-5 shadow-2xs transition-all duration-150 hover:border-brand-border hover:shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="text-base font-semibold text-ink transition-colors group-hover:text-brand">
                        {assignment.title}
                      </h2>
                      <StatusBadge value={sub.status} />
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <StatusBadge value={assignment.submissionType} />
                      <StatusBadge value={assignment.audience} />
                      {sub.joinedAfterAcknowledgment && (
                        <StatusBadge value="LATE_JOINER" />
                      )}
                    </div>

                    <p className="mt-3 line-clamp-2 text-sm text-muted">
                      {assignment.description}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <CalendarClock size={12} aria-hidden="true" />
                          Due {formatDate(assignment.dueAt)}
                        </span>
                        <span className="font-medium text-ink">
                          {formatRelativeDeadline(
                            assignment.dueAt,
                            Boolean(sub.confirmedAt),
                          )}
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 font-medium text-brand">
                        {isGroup && sub.isAcknowledged && sub.acknowledgedBy
                          ? `Ack by ${sub.acknowledgedBy.name}`
                          : "Open assignment"}
                        <ArrowRight
                          size={13}
                          className="transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Course-scoped Group panel */}
        <aside
          aria-label="Group management"
          className={cn("min-w-0", mobileTab !== "group" && "hidden lg:block")}
        >
          <GroupPanel
            course={course}
            myGroup={myGroup}
            progress={progress}
            invitations={invitations}
            reload={reload}
          />
        </aside>
      </div>
    </div>
  );
}
