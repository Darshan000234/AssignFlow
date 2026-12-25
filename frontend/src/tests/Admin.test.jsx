import { afterEach, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { api } from "../api/client";
import App from "../App";

afterEach(() => vi.restoreAllMocks());

HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
};

const profSession = {
  user: {
    id: "prof-1",
    name: "Professor Rao",
    email: "professor@example.com",
    role: "ADMIN",
  },
  roleLabel: "Professor",
  redirectTo: "/admin",
};

const sampleCourse = {
  id: "c-1",
  code: "CS301",
  title: "Database Systems",
  description: "SQL and transactions",
  joinCode: "DBS3X7K9",
  studentCount: 2,
  groupCount: 1,
  assignmentCount: 1,
  analytics: {
    confirmed: 1,
    late: 0,
    pending: 1,
    overdue: 0,
    completed: 1,
    totalSlots: 2,
    completionPercent: 50,
  },
};

test("professor dashboard displays real analytics and creates a course", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: profSession };
    if (path === "/admin/courses") return { data: { courses: [sampleCourse] } };
    throw new Error(`Unexpected GET ${path}`);
  });

  const postSpy = vi.spyOn(api, "post").mockResolvedValue({
    data: {
      course: {
        id: "c-2",
        code: "CS304",
        title: "Distributed Systems",
        joinCode: "DST8K2P4",
      },
    },
  });

  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <App />
    </MemoryRouter>
  );

  expect(await screen.findByText("Courses taught")).toBeVisible();
  expect(await screen.findByText("Database Systems")).toBeVisible();
  expect(screen.getByText("50%")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  await userEvent.type(screen.getByLabelText("Course code"), "cs304");
  await userEvent.type(
    screen.getByLabelText("Course title"),
    "Distributed Systems"
  );
  await userEvent.click(screen.getByRole("button", { name: "Create course" }));

  expect(postSpy).toHaveBeenCalledWith("/admin/courses", {
    code: "CS304",
    title: "Distributed Systems",
    description: "",
  });
});

test("course detail supports enrolling students and confirmable join-code rotation", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: profSession };
    if (path === "/admin/courses/c-1") {
      return {
        data: {
          course: sampleCourse,
          students: [
            {
              id: "s-1",
              name: "Asha Verma",
              email: "asha@example.com",
              enrolledAt: new Date().toISOString(),
            },
          ],
          groups: [
            {
              id: "g-1",
              name: "Schema Builders",
              memberCount: 1,
              createdAt: new Date().toISOString(),
              leader: { id: "s-1", name: "Asha Verma" },
              members: [
                {
                  id: "s-1",
                  name: "Asha Verma",
                  email: "asha@example.com",
                  isLeader: true,
                },
              ],
            },
          ],
          assignments: [],
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  const postSpy = vi.spyOn(api, "post").mockImplementation(async (path) => {
    if (path === "/admin/courses/c-1/enrollments") {
      return {
        data: {
          enrollment: { student: { name: "Kabir Shah" } },
        },
      };
    }
    if (path === "/admin/courses/c-1/join-code") {
      return {
        data: {
          course: { ...sampleCourse, joinCode: "NEW9M4K2" },
        },
      };
    }
    throw new Error(`Unexpected POST ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/admin/courses/c-1"]}>
      <App />
    </MemoryRouter>
  );

  expect(await screen.findByText("DBS3X7K9")).toBeVisible();

  // Switch to Students tab and enroll a student.
  await userEvent.click(screen.getByRole("tab", { name: /Students/ }));
  await userEvent.type(
    screen.getByLabelText("Enroll existing student by email"),
    "Kabir@Example.com"
  );
  await userEvent.click(screen.getByRole("button", { name: "Enroll student" }));

  expect(postSpy).toHaveBeenCalledWith("/admin/courses/c-1/enrollments", {
    email: "kabir@example.com",
  });

  // Switch to Groups tab and verify Group Leader label.
  await userEvent.click(screen.getByRole("tab", { name: /Groups/ }));
  expect(await screen.findByText("Schema Builders")).toBeVisible();
  expect(screen.getByText("Leader")).toBeVisible();

  // Rotate join code requires confirmation modal.
  await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
  expect(await screen.findByText("Regenerate join code?")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Regenerate code" })
  );

  expect(postSpy).toHaveBeenCalledWith("/admin/courses/c-1/join-code", {});
});