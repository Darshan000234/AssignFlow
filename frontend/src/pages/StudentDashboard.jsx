import { useState } from "react";
import {
  BookOpen,
  CircleAlert,
  CircleCheck,
  Clock,
  Mail,
  Plus,
  RefreshCw,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useAction } from "../hooks/useAction";
import { useAsyncData } from "../hooks/useAsyncData";
import { StudentCourseCard } from "../components/CourseCard";
import {
  Alert,
  Button,
  Card,
  CardSkeletonGrid,
  EmptyState,
  Field,
  KpiCard,
  KpiGrid,
  Modal,
  inputClass,
  useToast,
} from "../components/ui";

const JOIN_CODE_RE = /^[A-Z0-9]{6,12}$/;

function JoinCourseModal({ close, onJoined }) {
  const { run, busy, error, setError } = useAction();
  const [joinCode, setJoinCode] = useState("");
  const { notify } = useToast();

  function handleSubmit(e) {
    e.preventDefault();
    const normalized = joinCode.trim().toUpperCase();
    if (!JOIN_CODE_RE.test(normalized)) {
      setError("Enter a valid 6–12 character alphanumeric join code.");
      return;
    }

    run(async () => {
      const res = await api.post("/courses/join", { joinCode: normalized });
      const joined = res.data.course;
      notify(`Joined ${joined.code} — ${joined.title}`);
      onJoined();
      close();
    });
  }

  return (
    <Modal
      title="Join a course"
      description="Enter the unique join code shared by your professor."
      close={close}
      busy={busy}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field
          label="Course join code"
          htmlFor="join-course-code"
          hint="Example: WEB4M8P2 (letters and numbers, case-insensitive)"
        >
          <input
            id="join-course-code"
            type="text"
            autoFocus
            maxLength={12}
            placeholder="ENTER CODE"
            value={joinCode}
            onChange={(e) => {
              setJoinCode(e.target.value.toUpperCase());
              if (error) setError("");
            }}
            disabled={busy}
            className={`${inputClass(Boolean(error))} font-mono tracking-widest uppercase`}
          />
        </Field>

        {error && <Alert variant="error">{error}</Alert>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {busy ? "Enrolling…" : "Enroll in course"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function StudentDashboard() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [joinOpen, setJoinOpen] = useState(false);
  const { run: runInvite, busy: inviteBusy, error: inviteError } = useAction();
  const [actingInviteId, setActingInviteId] = useState(null);

  const { data, error, loading, refreshing, reload } = useAsyncData(
    async (signal) => {
      const [coursesRes, invitesRes] = await Promise.all([
        api.get("/courses", { signal }),
        api.get("/invitations", { signal }),
      ]);
      return {
        courses: coursesRes.data.courses,
        invitations: invitesRes.data.invitations,
      };
    },
    []
  );

  const courses = data?.courses ?? [];
  const invitations = data?.invitations ?? [];

  const totals = courses.reduce(
    (acc, course) => ({
      completed: acc.completed + course.completedCount,
      pending: acc.pending + course.pendingCount,
      overdue: acc.overdue + course.overdueCount,
    }),
    { completed: 0, pending: 0, overdue: 0 }
  );

  function respondInvitation(invitation, action) {
    setActingInviteId(invitation.id);
    runInvite(async () => {
      try {
        await api.patch(`/invitations/${invitation.id}`, { action });
        notify(
          action === "ACCEPT"
            ? `Joined ${invitation.group.name} in ${invitation.group.course.code}`
            : `Declined invitation from ${invitation.group.name}`
        );
        reload();
      } finally {
        setActingInviteId(null);
      }
    });
  }

  const firstName = user?.name?.split(" ")[0] || "Student";

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            My courses
          </h1>
          <p className="mt-1 text-sm text-muted">
            Welcome back, {firstName}. Open any course to view assignments and
            manage your group.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={reload}
            disabled={loading || refreshing}
            aria-label="Refresh courses"
          >
            <RefreshCw
              size={14}
              className={refreshing ? "animate-spin" : ""}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button onClick={() => setJoinOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            Join a course
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" title="Could not load dashboard">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={reload}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {!loading && data && (
        <KpiGrid>
          <KpiCard
            label="Enrolled courses"
            value={courses.length}
            icon={BookOpen}
            tone="brand"
          />
          <KpiCard
            label="Pending work"
            value={totals.pending}
            icon={Clock}
            tone="warning"
          />
          <KpiCard
            label="Completed"
            value={totals.completed}
            icon={CircleCheck}
            tone="success"
          />
          <KpiCard
            label="Overdue"
            value={totals.overdue}
            icon={CircleAlert}
            tone={totals.overdue > 0 ? "danger" : "neutral"}
          />
        </KpiGrid>
      )}

      {invitations.length > 0 && (
        <Card className="border-brand-border bg-brand-soft/40 p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2">
            <Mail size={16} className="text-brand" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">
              Pending group invitations ({invitations.length})
            </h2>
          </div>

          {inviteError && (
            <Alert variant="error" className="mb-3">
              {inviteError}
            </Alert>
          )}

          <div className="space-y-2.5">
            {invitations.map((inv) => {
              const isActing = inviteBusy && actingInviteId === inv.id;
              return (
                <div
                  key={inv.id}
                  className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand">
                        {inv.group.course.code}
                      </span>
                      <p className="text-sm font-semibold text-ink">
                        {inv.group.name}
                      </p>
                    </div>
                    <p className="text-xs text-muted">
                      {inv.group.course.title} · Invited by{" "}
                      <span className="font-medium text-ink">
                        {inv.group.creator.name}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={inviteBusy}
                      onClick={() => respondInvitation(inv, "DECLINE")}
                    >
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      loading={isActing}
                      disabled={inviteBusy}
                      onClick={() => respondInvitation(inv, "ACCEPT")}
                    >
                      Accept
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <section aria-label="Enrolled courses" className="space-y-3">
        {loading ? (
          <CardSkeletonGrid count={3} />
        ) : courses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No enrolled courses yet"
            description="Ask your professor for an 8-character course join code to access assignments and collaborate with your group."
            action={
              <Button onClick={() => setJoinOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                Join your first course
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <StudentCourseCard key={course.id} course={course} />
            ))}
          </div>
        )}
      </section>

      {joinOpen && (
        <JoinCourseModal close={() => setJoinOpen(false)} onJoined={reload} />
      )}
    </div>
  );
}