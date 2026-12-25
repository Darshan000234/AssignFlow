import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  Crown,
  ExternalLink,
  Info,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useAsyncData } from "../hooks/useAsyncData";
import { ConfirmModal } from "../components/ConfirmModal";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  CardSkeletonGrid,
  CompletionMark,
  ProgressBar,
  StatusBadge,
  useToast,
} from "../components/ui";
import {
  formatDate,
  formatRelativeDeadline,
  formatShortDate,
} from "../utils/format";

export function StudentAssignment() {
  const { id } = useParams();
  const { notify } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);

  const { data, error, loading, refreshing, reload } = useAsyncData(
    async (signal) => {
      const res = await api.get(`/assignments/${id}`, { signal });
      return res.data.assignment;
    },
    [id],
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[{ label: "Courses", to: "/student" }, { label: "Loading…" }]}
        />
        <CardSkeletonGrid count={2} />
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
        <Alert variant="error" title="Could not load assignment">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={reload}>
              Try again
            </Button>
          </div>
        </Alert>
        <Link
          to="/student"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to courses
        </Link>
      </div>
    );
  }

  const assignment = data;
  const sub = assignment.mySubmission;
  const isGroup = assignment.submissionType === "GROUP";
  const isCompleted = Boolean(sub.confirmedAt);
  const isLate = sub.status === "LATE";
  const myGroup = assignment.myGroup;
  const canLeaderAck = Boolean(isGroup && myGroup?.isLeader);

  const progressTone = !isCompleted
    ? sub.status === "OVERDUE"
      ? "danger"
      : "brand"
    : isLate
      ? "warning"
      : "success";

  async function handleConfirmSubmit() {
    await api.put(`/assignments/${assignment.id}/confirmation`, {
      confirmed: true,
    });
    setJustCompleted(true);
    notify(
      isGroup
        ? `Acknowledged submission for ${myGroup.name}`
        : "Submission confirmed",
    );
    reload();
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <Breadcrumbs
          items={[
            { label: "Courses", to: "/student" },
            {
              label: assignment.course.code,
              to: `/student/courses/${assignment.course.id}`,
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
                {assignment.course.title} · {assignment.professor.name}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {assignment.title}
            </h1>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={sub.status} />
              <StatusBadge value={assignment.submissionType} />
              <StatusBadge value={assignment.audience} />
              {sub.joinedAfterAcknowledgment && (
                <StatusBadge value="LATE_JOINER" />
              )}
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
        <Alert variant="warning" title="Could not refresh latest status">
          {error}
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        {/* Left: Instructions, deadline & external OneDrive link */}
        <div className="min-w-0 space-y-5">
          <Card className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Instructions
            </h2>
            <p className="whitespace-pre-wrap text-sm leading-6 text-ink">
              {assignment.description}
            </p>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Deadline &amp; submission folder
                </h2>
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
                  <CalendarClock
                    size={15}
                    className="shrink-0 text-muted"
                    aria-hidden="true"
                  />
                  <span className="font-semibold tabular-nums">
                    {formatDate(assignment.dueAt)}
                  </span>
                  <span className="text-xs text-muted">
                    ({formatRelativeDeadline(assignment.dueAt, isCompleted)})
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-lg border border-line bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-ink">
                  External OneDrive upload
                </p>
                <p className="text-xs text-muted">
                  Upload your deliverable externally first, then return here to{" "}
                  {isGroup
                    ? "have your group leader acknowledge it."
                    : "confirm your submission."}
                </p>
              </div>
              <a
                href={assignment.oneDriveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink shadow-2xs transition-colors hover:border-brand-border hover:text-brand"
              >
                Open OneDrive
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          </Card>
        </div>

        {/* Right: Submission progress, acknowledgment state & group roster */}
        <div className="min-w-0 space-y-5">
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">
                {isGroup ? "Group acknowledgment" : "Submission status"}
              </h2>
              {isCompleted && (
                <CompletionMark
                  size={20}
                  className={justCompleted ? "animate-pop" : ""}
                />
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Completion progress</span>
                <span className="font-medium text-ink">
                  {isCompleted ? "Recorded" : "Awaiting confirmation"}
                </span>
              </div>
              <ProgressBar
                value={isCompleted ? 100 : 0}
                tone={progressTone}
                label={
                  isGroup
                    ? "Group acknowledgment progress"
                    : "Individual submission progress"
                }
              />
            </div>

            {isCompleted ? (
              <div className="space-y-3">
                <div
                  className={
                    isLate
                      ? "rounded-lg border border-amber-200 bg-warning-soft/70 p-3.5 text-sm text-warning-ink"
                      : "rounded-lg border border-emerald-200 bg-success-soft/70 p-3.5 text-sm text-success-ink"
                  }
                >
                  <p className="font-semibold">
                    {isGroup
                      ? isLate
                        ? "Acknowledged after deadline (Late)"
                        : "Group submission acknowledged"
                      : isLate
                        ? "Confirmed after deadline (Late)"
                        : "Submission confirmed"}
                  </p>
                  <p className="mt-1 text-xs leading-5 tabular-nums">
                    {isGroup && sub.acknowledgedBy ? (
                      <>
                        Acknowledged by{" "}
                        <span className="font-semibold">
                          {sub.acknowledgedBy.name}
                        </span>{" "}
                        on {formatDate(sub.confirmedAt)}.
                      </>
                    ) : (
                      <>Confirmed on {formatDate(sub.confirmedAt)}.</>
                    )}
                  </p>
                  {isLate && (
                    <p className="mt-1 text-xs">
                      Late records still count toward completion and remain
                      flagged for your professor.
                    </p>
                  )}
                </div>

                {sub.joinedAfterAcknowledgment && myGroup && (
                  <Alert variant="warning" title="Joined after acknowledgment">
                    You joined{" "}
                    <span className="font-semibold">{myGroup.name}</span> after{" "}
                    <span className="font-semibold">
                      {sub.acknowledgedBy?.name || "your group leader"}
                    </span>{" "}
                    acknowledged this submission. The group status is complete,
                    but this does not record a personal submission from you.
                  </Alert>
                )}
              </div>
            ) : isGroup ? (
              canLeaderAck ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5 rounded-lg border border-brand-border bg-brand-soft/60 p-3 text-xs text-indigo-950">
                    <Crown
                      size={14}
                      className="mt-0.5 shrink-0 text-brand"
                      aria-hidden="true"
                    />
                    <p>
                      You are the{" "}
                      <span className="font-semibold">Group Leader</span> for{" "}
                      <span className="font-semibold">{myGroup.name}</span>.
                      Once your team uploads to OneDrive, acknowledge below to
                      mark submission for all members.
                    </p>
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => setConfirmOpen(true)}
                  >
                    <ShieldCheck size={16} aria-hidden="true" />
                    Acknowledge group submission
                  </Button>
                </div>
              ) : (
                <Alert variant="info" title="Waiting for group leader">
                  Only your group leader (
                  <span className="font-semibold">
                    {myGroup?.leader?.name || "Group Leader"}
                  </span>
                  ) can acknowledge this submission.
                </Alert>
              )
            ) : (
              <div className="space-y-3">
                <p className="flex items-start gap-2 text-xs text-muted">
                  <Clock
                    size={14}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  Confirm only after uploading your file to the OneDrive folder.
                </p>
                <Button className="w-full" onClick={() => setConfirmOpen(true)}>
                  Yes, I have submitted
                </Button>
              </div>
            )}
          </Card>

          {isGroup && myGroup && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Users
                    size={16}
                    className="shrink-0 text-brand"
                    aria-hidden="true"
                  />
                  {myGroup.name}
                </h2>
                <span className="text-xs tabular-nums text-muted">
                  {myGroup.members?.length ?? 0}{" "}
                  {myGroup.members?.length === 1 ? "member" : "members"}
                </span>
              </div>

              <ul className="divide-y divide-slate-100">
                {(myGroup.members ?? []).map((member) => (
                  <li
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {member.name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        Joined {formatShortDate(member.joinedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {member.isLeader && (
                        <StatusBadge value="LEADER" label="Leader" />
                      )}
                      {member.joinedAfterAcknowledgment && (
                        <StatusBadge value="LATE_JOINER" />
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              <div className="border-t border-slate-100 pt-2.5">
                <Link
                  to={`/student/courses/${assignment.course.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                >
                  <Info size={12} aria-hidden="true" />
                  Manage group in {assignment.course.code}
                </Link>
              </div>
            </Card>
          )}
        </div>
      </div>

      {confirmOpen && (
        <ConfirmModal
          title={
            isGroup ? "Acknowledge group submission" : "Confirm submission"
          }
          description={assignment.title}
          confirmLabel={
            isGroup ? "Confirm group acknowledgment" : "Confirm submission"
          }
          warning="Have you uploaded the deliverable to OneDrive? This timestamp is preserved permanently and cannot be undone here."
          groupInfo={
            isGroup && myGroup
              ? {
                  name: myGroup.name,
                  memberCount: myGroup.members?.length ?? 1,
                }
              : null
          }
          onConfirm={handleConfirmSubmit}
          onCheckStatus={reload}
          close={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}
