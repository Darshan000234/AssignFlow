import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider, Card } from "./components/ui";
import { Layout } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";

// Temporary clean placeholders replaced in Phases 4.3, 4.4, 5.1, and 5.2.
function WorkspacePlaceholder({ title, subtitle }) {
  return (
    <Card className="space-y-1.5">
      <h1 className="text-xl font-semibold text-ink">{title}</h1>
      <p className="text-sm text-muted">{subtitle}</p>
    </Card>
  );
}

function AppRoutes() {
  const { user, redirectTo } = useAuth();

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route
          path="/register"
          element={<AuthPage key="register" mode="register" />}
        />
        <Route path="*" element={<Navigate replace to="/login" />} />
      </Routes>
    );
  }

  const isProfessor = user.role === "ADMIN";
  const home = redirectTo || (isProfessor ? "/admin" : "/student");

  return (
    <Layout>
      <Routes>
        {isProfessor ? (
          <>
            <Route
              path="/admin"
              element={
                <WorkspacePlaceholder
                  title="Professor Dashboard"
                  subtitle="Course cards and analytics are wired in Phase 4.4."
                />
              }
            />
            <Route
              path="/admin/courses/:courseId"
              element={
                <WorkspacePlaceholder
                  title="Course Management"
                  subtitle="Course assignments, enrollment, and groups are wired in Phase 4.4."
                />
              }
            />
            <Route
              path="/admin/assignments/:id"
              element={
                <WorkspacePlaceholder
                  title="Submission Monitoring"
                  subtitle="Filtered report view is wired in Phase 5.2."
                />
              }
            />
          </>
        ) : (
          <>
            <Route
              path="/student"
              element={
                <WorkspacePlaceholder
                  title="Student Dashboard"
                  subtitle="Enrolled courses grid and join-by-code flow are wired in Phase 4.3."
                />
              }
            />
            <Route
              path="/student/courses/:courseId"
              element={
                <WorkspacePlaceholder
                  title="Course Workspace"
                  subtitle="Course assignments and group panel are wired in Phase 4.3."
                />
              }
            />
            <Route
              path="/student/assignments/:id"
              element={
                <WorkspacePlaceholder
                  title="Assignment Details"
                  subtitle="Submission & leader acknowledgment page is wired in Phase 5.1."
                />
              }
            />
          </>
        )}
        <Route path="*" element={<Navigate replace to={home} />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ToastProvider>
  );
}