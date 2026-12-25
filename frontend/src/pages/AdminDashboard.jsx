import { useState } from "react";
import {
  BookOpen,
  Clock,
  FileText,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useAsyncData } from "../hooks/useAsyncData";
import { ProfessorCourseCard } from "../components/CourseCard";
import { CourseModal } from "../components/CourseModal";
import {
  Alert,
  Button,
  CardSkeletonGrid,
  EmptyState,
  KpiCard,
  KpiGrid,
} from "../components/ui";

export function AdminDashboard() {
  const { user } = useAuth();
  const [createOpen, setCreateOpen] = useState(false);

  const { data, error, loading, refreshing, reload } = useAsyncData(
    async (signal) => {
      const res = await api.get("/admin/courses", { signal });
      return res.data.courses;
    },
    []
  );

  const courses = data ?? [];

  const totals = courses.reduce(
    (acc, course) => ({
      enrollments: acc.enrollments + course.studentCount,
      assignments: acc.assignments + course.assignmentCount,
      pending: acc.pending + course.analytics.pending,
      overdue: acc.overdue + course.analytics.overdue,
    }),
    { enrollments: 0, assignments: 0, pending: 0, overdue: 0 }
  );

  const firstName = user?.name || "Professor";

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Courses taught
          </h1>
          <p className="mt-1 text-sm text-muted">
            {firstName} · Monitor course enrollments, assignment progress, and
            group acknowledgments.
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
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            New course
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" title="Could not load courses">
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
            label="Courses taught"
            value={courses.length}
            icon={BookOpen}
            tone="brand"
          />
          <KpiCard
            label="Enrollments"
            value={totals.enrollments}
            hint="Across your courses"
            icon={Users}
            tone="success"
          />
          <KpiCard
            label="Published tasks"
            value={totals.assignments}
            icon={FileText}
            tone="neutral"
          />
          <KpiCard
            label="Pending & overdue"
            value={totals.pending + totals.overdue}
            hint={`${totals.overdue} overdue`}
            icon={Clock}
            tone={totals.overdue > 0 ? "danger" : "warning"}
          />
        </KpiGrid>
      )}

      <section aria-label="Courses you teach" className="space-y-3">
        {loading ? (
          <CardSkeletonGrid count={3} />
        ) : courses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No courses yet"
            description="Create your first course to generate a student join code, enroll learners, and publish assignments."
            action={
              <Button onClick={() => setCreateOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                Create your first course
              </Button>
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {courses.map((course) => (
                <ProfessorCourseCard key={course.id} course={course} />
              ))}
            </div>
            <p className="text-xs text-muted">
              Submission slots count 1 per eligible student on individual tasks
              and 1 per targeted group on group tasks. Late submissions count
              toward completion and remain flagged.
            </p>
          </>
        )}
      </section>

      {createOpen && (
        <CourseModal
          close={() => setCreateOpen(false)}
          onSaved={reload}
        />
      )}
    </div>
  );
}