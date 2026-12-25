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

const studentSession = {
  user: {
    id: "stu-1",
    name: "Asha Verma",
    email: "asha@example.com",
    role: "STUDENT",
  },
  roleLabel: "Student",
  redirectTo: "/student",
};

test("student visiting /admin is redirected and only fetches student endpoints", async () => {
  const getSpy = vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: studentSession };
    if (path === "/courses") return { data: { courses: [] } };
    if (path === "/invitations") return { data: { invitations: [] } };
    throw new Error(`Unexpected GET ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <App />
    </MemoryRouter>
  );

  expect(await screen.findByText("No enrolled courses yet")).toBeVisible();
  expect(getSpy.mock.calls.some(([path]) => path.startsWith("/admin"))).toBe(
    false
  );
});

test("join course modal normalizes join code and shows backend error cleanly", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: studentSession };
    if (path === "/courses") return { data: { courses: [] } };
    if (path === "/invitations") return { data: { invitations: [] } };
    return { data: {} };
  });

  const postSpy = vi
    .spyOn(api, "post")
    .mockRejectedValueOnce({
      response: {
        status: 404,
        data: { error: { message: "No course matched that join code" } },
      },
    })
    .mockResolvedValueOnce({
      data: { course: { code: "CS302", title: "Web Engineering" } },
    });

  render(
    <MemoryRouter initialEntries={["/student"]}>
      <App />
    </MemoryRouter>
  );

  await userEvent.click(
    await screen.findByRole("button", { name: "Join a course" })
  );

  const input = screen.getByLabelText("Course join code");
  await userEvent.type(input, "web4m8p2");
  await userEvent.click(
    screen.getByRole("button", { name: "Enroll in course" })
  );

  expect(postSpy).toHaveBeenCalledWith("/courses/join", {
    joinCode: "WEB4M8P2",
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No course matched that join code"
  );

  await userEvent.click(
    screen.getByRole("button", { name: "Enroll in course" })
  );
  expect(postSpy).toHaveBeenCalledTimes(2);
});

test("clicking an enrolled course card opens its assignments and group panel", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: studentSession };
    if (path === "/courses") {
      return {
        data: {
          courses: [
            {
              id: "c-1",
              code: "CS301",
              title: "Database Systems",
              description: "SQL & schema design",
              professor: { name: "Professor Rao" },
              assignmentCount: 2,
              completedCount: 1,
              pendingCount: 1,
              overdueCount: 0,
              completionPercent: 50,
              nextDueAt: new Date(Date.now() + 86_400_000).toISOString(),
              myGroup: { id: "g-1", name: "Schema Builders", isLeader: true },
            },
          ],
        },
      };
    }
    if (path === "/invitations") return { data: { invitations: [] } };
    if (path === "/courses/c-1") {
      return {
        data: {
          course: {
            id: "c-1",
            code: "CS301",
            title: "Database Systems",
            description: "SQL & schema design",
            professor: { name: "Professor Rao" },
          },
          myGroup: {
            id: "g-1",
            name: "Schema Builders",
            isLeader: true,
            leader: { id: "stu-1", name: "Asha Verma" },
            members: [
              {
                id: "stu-1",
                name: "Asha Verma",
                email: "asha@example.com",
                joinedAt: new Date().toISOString(),
                isLeader: true,
              },
            ],
          },
          assignments: [
            {
              id: "a-1",
              title: "Schema Milestone",
              description: "Team DB submission",
              dueAt: new Date(Date.now() + 86_400_000).toISOString(),
              audience: "GROUPS",
              submissionType: "GROUP",
              mySubmission: {
                status: "PENDING",
                confirmedAt: null,
                isAcknowledged: false,
                acknowledgedBy: null,
                joinedAfterAcknowledgment: false,
              },
            },
          ],
        },
      };
    }
    if (path === "/courses/c-1/groups/me/progress") {
      return {
        data: {
          progress: {
            completeAssignments: 0,
            totalAssignments: 1,
            percent: 0,
          },
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/student"]}>
      <App />
    </MemoryRouter>
  );

  await userEvent.click(await screen.findByText("Database Systems"));
  expect(await screen.findByText("Schema Milestone")).toBeVisible();
  expect(screen.getAllByText("Schema Builders").length).toBeGreaterThanOrEqual(
    1
  );
});