import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  CalendarClock,
  ChartColumn,
  ExternalLink,
  FileText,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Trash2,
  RefreshCw,
  RotateCw,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useAction } from "../hooks/useAction";
import { useAsyncData } from "../hooks/useAsyncData";
import { CourseModal } from "../components/CourseModal";
import { AssignmentModal } from "../components/AssignmentModal";
import { ConfirmModal } from "../components/ConfirmModal";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  CardSkeletonGrid,
  CopyButton,
  EmptyState,
  Field,
  Modal,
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RotateJoinCodeModal({ course, close, onRotated }) {
  const { run, busy, error } = useAction();
  const { notify } = useToast();

  function confirmRotate() {
    run(async () => {
      const res = await api.post(`/admin/courses/${course.id}/join-code`, {});
      notify(`New join code generated: ${res.data.course.joinCode}`);
      onRotated();
      close();
    });
  }

  return (
    <Modal
      title="Regenerate join code?"
      description={`The current code (${course.joinCode}) will stop working immediately. Students already enrolled in ${course.code} will remain enrolled.`}
      close={close}
      busy={busy}
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={confirmRotate}>
            <RotateCw size={14} aria-hidden="true" />
            {busy ? "Regenerating…" : "Regenerate code"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function StudentsTab({ courseId, students, reload }) {
  const { notify } = useToast();
  const { run, busy, error, setError } = useAction();
  const [email, setEmail] = useState("");

  function handleEnroll(e) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) {
      setError("Enter a valid student email address.");
      return;
    }

    run(async () => {
      const res = await api.post(`/admin/courses/${courseId}/enrollments`, {
        email: trimmed,
      });
      setEmail("");
      notify(`Enrolled ${res.data.enrollment.student.name}`);
      reload();
    });
  }

  return (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <form
          onSubmit={handleEnroll}
          noValidate
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <Field
              label="Enroll existing student by email"
              htmlFor="enroll-email"
              hint="Student must already have a registered AssignFlow account."
            >
              <input
                id="enroll-email"
                type="email"
                placeholder="student@assignflow.example"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                disabled={busy}
                className={inputClass(Boolean(error))}
              />
            </Field>
          </div>
          <Button
            type="submit"
            loading={busy}
            className="shrink-0 sm:mb-[22px]"
          >
            <UserPlus size={15} aria-hidden="true" />
            {busy ? "Enrolling…" : "Enroll student"}
          </Button>
        </form>
        {error && (
          <Alert variant="error" className="mt-3">
            {error}
          </Alert>
        )}
      </Card>

      {students.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No students enrolled yet"
          description="Share the course join code above or enroll a student directly using their email address."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs font-medium text-muted">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3 text-right">Enrolled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-medium text-ink">
                      {student.name}
                    </td>
                    <td className="px-5 py-3 text-muted">{student.email}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-xs text-muted">
                      {formatShortDate(student.enrolledAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function GroupsTab({ groups }) {
  if (groups.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No groups formed yet"
        description="Enrolled students can create course-scoped groups and invite classmates from their course workspace."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {groups.map((group) => (
        <Card key={group.id} className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-ink">
                {group.name}
              </h3>
              <p className="text-xs text-muted">
                {group.memberCount}{" "}
                {group.memberCount === 1 ? "member" : "members"} · Created{" "}
                {formatShortDate(group.createdAt)}
              </p>
            </div>
          </div>

          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {group.members.map((member) => (
              <li
                key={member.id}
                className="flex items-center justify-between gap-2 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {member.name}
                  </p>
                  <p className="truncate text-xs text-muted">{member.email}</p>
                </div>
                {member.isLeader && (
                  <StatusBadge value="LEADER" label="Leader" />
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

export function AdminCourse() {
  const { courseId } = useParams();
  const [tab, setTab] = useState("assignments");
  const { notify } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [assignmentDraft, setAssignmentDraft] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, error, loading, refreshing, reload } = useAsyncData(
    async (signal) => {
      const res = await api.get(`/admin/courses/${courseId}`, { signal });
      return res.data;
    },
    [courseId],
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[{ label: "Courses", to: "/admin" }, { label: "Loading…" }]}
        />
        <CardSkeletonGrid count={3} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <Breadcrumbs
          items={[{ label: "Courses", to: "/admin" }, { label: "Unavailable" }]}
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

  const { course, students, groups, assignments } = data;

  const tabs = [
    { id: "assignments", label: "Assignments", count: assignments.length },
    { id: "students", label: "Students", count: students.length },
    { id: "groups", label: "Groups", count: groups.length },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <Breadcrumbs
          items={[{ label: "Courses", to: "/admin" }, { label: course.code }]}
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <span className="inline-flex rounded-md bg-brand-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-brand">
              {course.code}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {course.title}
            </h1>
            {course.description && (
              <p className="max-w-2xl text-sm text-muted">
                {course.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditOpen(true)}
            >
              <Pencil size={14} aria-hidden="true" />
              Edit course
            </Button>
          </div>
        </div>
      </div>

      {/* Join code banner */}
        <Card className="flex flex-col gap-4 border-brand-border bg-brand-soft/35 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"
            aria-hidden="true"
          >
            <KeyRound size={17} />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">
              Student join code
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Share this code so students can self-enroll in {course.code}.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-lg border border-brand-border bg-surface px-3.5 py-1.5 font-mono text-base font-bold tracking-widest text-ink">
            {course.joinCode}
          </code>
          <CopyButton
            value={course.joinCode}
            label="Copy"
            toastMessage={`Copied join code ${course.joinCode}`}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRotateOpen(true)}
          >
            <RotateCw size={13} aria-hidden="true" />
            Regenerate
          </Button>
        </div>
      </Card>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Course management sections"
        className="flex flex-nowrap gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:gap-2 sm:px-4",
                active
                  ? "border-brand text-brand"
                  : "border-transparent text-muted hover:text-ink",
              )}
            >
              {item.label}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                  active
                    ? "bg-brand-soft text-brand"
                    : "bg-slate-100 text-muted",
                )}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {tab === "assignments" && (
        <section aria-label="Course assignments" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">
              Assignments with existing confirmations or acknowledgments are
              locked from deletion.
            </p>
            <Button size="sm" onClick={() => setAssignmentDraft({})}>
              <Plus size={15} aria-hidden="true" />
              New assignment
            </Button>
          </div>

          {assignments.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No assignments published yet"
              description="Create your first individual or group assignment for this course."
            />
          ) : (
            <div className="space-y-3">
              {assignments.map((assignment) => {
                const { stats } = assignment;
                const slotLabel =
                  assignment.submissionType === "GROUP" ? "groups" : "students";
                return (
                  <Card key={assignment.id} className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <h2 className="text-base font-semibold text-ink">
                          {assignment.title}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge value={assignment.submissionType} />
                          <StatusBadge value={assignment.audience} />
                          {assignment.hasActivity && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-muted">
                              <Lock size={10} aria-hidden="true" />
                              Has activity
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right text-xs text-muted">
                        <p className="inline-flex items-center gap-1 tabular-nums">
                          <CalendarClock size={12} aria-hidden="true" />
                          Due {formatDate(assignment.dueAt)}
                        </p>
                        <p className="mt-0.5 font-medium text-ink">
                          {formatRelativeDeadline(assignment.dueAt)}
                        </p>
                      </div>
                    </div>

                    <p className="line-clamp-2 text-sm text-muted">
                      {assignment.description}
                    </p>

                    <div className="space-y-1.5 rounded-lg border border-line bg-canvas p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-ink tabular-nums">
                          {stats.completed}/{stats.total} {slotLabel} completed
                        </span>
                        <span className="text-muted tabular-nums">
                          {stats.late > 0 ? `${stats.late} late · ` : ""}
                          {stats.pending} pending · {stats.overdue} overdue
                        </span>
                      </div>
                      <ProgressBar
                        value={stats.percent}
                        label={`${assignment.title} completion`}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                      <a
                        href={assignment.oneDriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                      >
                        Open OneDrive folder
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setAssignmentDraft(assignment)}
                        >
                          <Pencil size={13} aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          variant="dangerSoft"
                          size="sm"
                          disabled={assignment.hasActivity}
                          aria-label={`Delete ${assignment.title}`}
                          title={
                            assignment.hasActivity
                              ? "Cannot delete: students or groups have already submitted."
                              : "Delete assignment"
                          }
                          onClick={() => setDeleteTarget(assignment)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          Delete
                        </Button>
                        <Link
                          to={`/admin/assignments/${assignment.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-brand-hover"
                        >
                          <ChartColumn size={13} aria-hidden="true" />
                          View report
                        </Link>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "students" && (
        <StudentsTab courseId={course.id} students={students} reload={reload} />
      )}

      {tab === "groups" && <GroupsTab groups={groups} />}

      {editOpen && (
        <CourseModal
          course={course}
          close={() => setEditOpen(false)}
          onSaved={reload}
        />
      )}

      {rotateOpen && (
        <RotateJoinCodeModal
          course={course}
          close={() => setRotateOpen(false)}
          onRotated={reload}
        />
      )}

      {assignmentDraft && (
        <AssignmentModal
          course={course}
          assignment={assignmentDraft.id ? assignmentDraft : null}
          groups={groups}
          close={() => setAssignmentDraft(null)}
          onSaved={reload}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          title="Delete assignment?"
          description={deleteTarget.title}
          confirmLabel="Delete assignment"
          confirmVariant="danger"
          warning="Only assignments with zero student confirmations or group acknowledgments can be deleted. This action cannot be undone."
          onConfirm={async () => {
            await api.delete(`/admin/assignments/${deleteTarget.id}`);
            notify(`Deleted "${deleteTarget.title}"`);
            reload();
          }}
          onCheckStatus={reload}
          close={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
