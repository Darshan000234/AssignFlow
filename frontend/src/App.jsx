import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./components/ui";
import { Layout } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { StudentDashboard } from "./pages/StudentDashboard";
import { StudentCourse } from "./pages/StudentCourse";
import { StudentAssignment } from "./pages/StudentAssignment";
import { AdminDashboard } from "./pages/AdminDashboard";
import { AdminCourse } from "./pages/AdminCourse";
import { AdminReport } from "./pages/AdminReport";
import { Navigate, Route, Routes } from "react-router-dom";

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
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/courses/:courseId" element={<AdminCourse />} />
            <Route path="/admin/assignments/:id" element={<AdminReport />} />
          </>
        ) : (
          <>
            <Route path="/student" element={<StudentDashboard />} />
            <Route
              path="/student/courses/:courseId"
              element={<StudentCourse />}
            />
            <Route
              path="/student/assignments/:id"
              element={<StudentAssignment />}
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
