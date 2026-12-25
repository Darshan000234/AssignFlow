import { afterEach, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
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

const course = {
  id: "c-1",
  code: "CS301",
  title: "Database Systems",
  description: "SQL and modeling",
  joinCode: "DBS3X7K9",
  studentCount: 2,
  groupCount: 1,
  assignmentCount: 2,
};

const courseGroup = {
  id: "g-1",
  name: "Schema Builders",
  leader: { id: "s-1", name: "Asha Verma" },
  createdAt: "2026-12-01T00:00:00.000Z",
  memberCount: 2,
  members: [
    {
      id: "s-1",
      name: "Asha Verma",
      email: "asha@example.com",
      isLeader: true,
    },
    {
      id: "s-2",
      name: "Neha Joshi",
      email: "neha@example.com",
      isLeader: false,
    },
  ],
};

test("selecting GROUP submission type automatically locks audience to GROUPS and lists only course groups", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: profSession };
    if (path === "/admin/courses/c-1") {
      return {
        data: {
          course,
          students: [],
          groups: [courseGroup],
          assignments: [],
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  const postSpy = vi.spyOn(api, "post").mockResolvedValue({
    data: { assignment: { id: "a-new" } },
  });

  render(
    <MemoryRouter initialEntries={["/admin/courses/c-1"]}>
      <App />
    </MemoryRouter>
  );

  await userEvent.click(
    await screen.findByRole("button", { name: "New assignment" })
  );

  const dialog = screen.getByRole("dialog");
  await userEvent.type(
    within(dialog).getByLabelText("Title"),
    "Schema Milestone"
  );
  await userEvent.type(
    within(dialog).getByLabelText("Instructions"),
    "Submit team ER schema."
  );
  await userEvent.type(
    within(dialog).getByLabelText("Due date and time"),
    "2030-05-10T14:30"
  );
  await userEvent.type(
    within(dialog).getByLabelText("OneDrive sharing link"),
    "https://1drv.ms/f/team-demo"
  );

  await userEvent.selectOptions(
    within(dialog).getByLabelText("Submission type"),
    "GROUP"
  );

  const audienceSelect = within(dialog).getByLabelText("Audience");
  expect(audienceSelect).toHaveValue("GROUPS");
  expect(audienceSelect).toBeDisabled();

  // Group checkbox for this course is shown and required.
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Publish assignment" })
  );
  expect(
    await within(dialog).findByText("Select at least one group in this course.")
  ).toBeVisible();
  expect(postSpy).not.toHaveBeenCalled();

  await userEvent.click(within(dialog).getByText("Schema Builders"));
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Publish assignment" })
  );

  expect(postSpy).toHaveBeenCalledWith(
    "/admin/assignments",
    expect.objectContaining({
      courseId: "c-1",
      title: "Schema Milestone",
      submissionType: "GROUP",
      audience: "GROUPS",
      groupIds: ["g-1"],
    })
  );
},15000);

test("supports guarded deletion and surfaces 409 ASSIGNMENT_HAS_ACTIVITY cleanly", async () => {
  const emptyTask = {
    id: "a-empty",
    title: "Draft Spec",
    description: "Safe to delete.",
    dueAt: "2030-05-10T10:00:00.000Z",
    oneDriveUrl: "https://1drv.ms/f/demo",
    audience: "ALL",
    submissionType: "INDIVIDUAL",
    targets: [],
    hasActivity: false,
    stats: { total: 2, completed: 0, late: 0, pending: 2, overdue: 0, percent: 0 },
  };
  const activeTask = {
    ...emptyTask,
    id: "a-active",
    title: "Submitted Task",
    hasActivity: true,
    stats: { total: 2, completed: 1, late: 0, pending: 1, overdue: 0, percent: 50 },
  };

  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: profSession };
    if (path === "/admin/courses/c-1") {
      return {
        data: {
          course,
          students: [],
          groups: [courseGroup],
          assignments: [emptyTask, activeTask],
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  // Simulate concurrent student submission causing backend 409 on delete.
  const delSpy = vi.spyOn(api, "delete").mockRejectedValueOnce({
    response: {
      status: 409,
      data: {
        error: {
          code: "ASSIGNMENT_HAS_ACTIVITY",
          message:
            "Cannot delete an assignment that already has student confirmations or group acknowledgments.",
        },
      },
    },
  });

  render(
    <MemoryRouter initialEntries={["/admin/courses/c-1"]}>
      <App />
    </MemoryRouter>
  );

  // Active assignment delete button is disabled preventively.
  expect(
    await screen.findByRole("button", { name: "Delete Submitted Task" })
  ).toBeDisabled();

  // Clicking delete on empty task opens confirmation dialog and handles 409.
  await userEvent.click(
    screen.getByRole("button", { name: "Delete Draft Spec" })
  );
  const dialog = screen.getByRole("dialog");
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Delete assignment" })
  );

  expect(delSpy).toHaveBeenCalledWith("/admin/assignments/a-empty");
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Cannot delete an assignment that already has student confirmations or group acknowledgments."
  );
});

test("report filters by status while preserving unfiltered summary metrics and late-joiner badges", async () => {
  const baseReport = {
    assignment: {
      id: "a-grp",
      courseId: "c-1",
      title: "Schema Design Milestone",
      audience: "GROUPS",
      submissionType: "GROUP",
      dueAt: "2026-12-30T12:00:00.000Z",
      course: { id: "c-1", code: "CS301", title: "Database Systems" },
    },
    summary: {
      totalStudents: 3,
      confirmedStudents: 2,
      onTimeConfirmedStudents: 0,
      acknowledgedStudents: 2,
      lateStudents: 0,
      pendingStudents: 1,
      overdueStudents: 0,
      studentPercent: 67,
      totalGroups: 2,
      reportedGroups: 1,
      completeGroups: 1,
      groupPercent: 50,
    },
  };

  const getSpy = vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: profSession };
    if (path === "/admin/assignments/a-grp/report?status=ALL") {
      return {
        data: {
          report: {
            ...baseReport,
            filter: "ALL",
            matchedStudents: 3,
            groups: [
              {
                id: "g-1",
                name: "Schema Builders",
                creatorId: "s-1",
                acknowledgedBy: { id: "s-1", name: "Asha Verma" },
                acknowledgedAt: "2026-12-24T12:00:00.000Z",
                confirmed: 2,
                total: 2,
                percent: 100,
                status: "COMPLETE",
                acknowledgmentStatus: "ACKNOWLEDGED",
                students: [
                  {
                    id: "s-1",
                    name: "Asha Verma",
                    email: "asha@example.com",
                    status: "ACKNOWLEDGED",
                    confirmedAt: "2026-12-24T12:00:00.000Z",
                    isLeader: true,
                    acknowledgedBy: { id: "s-1", name: "Asha Verma" },
                    joinedAfterAcknowledgment: false,
                  },
                  {
                    id: "s-2",
                    name: "Neha Joshi",
                    email: "neha@example.com",
                    status: "ACKNOWLEDGED",
                    confirmedAt: "2026-12-24T12:00:00.000Z",
                    isLeader: false,
                    acknowledgedBy: { id: "s-1", name: "Asha Verma" },
                    joinedAfterAcknowledgment: true,
                  },
                ],
              },
            ],
            ungrouped: [],
          },
        },
      };
    }
    if (path === "/admin/assignments/a-grp/report?status=PENDING") {
      return {
        data: {
          report: {
            ...baseReport,
            filter: "PENDING",
            matchedStudents: 1,
            groups: [
              {
                id: "g-2",
                name: "Query Ninjas",
                creatorId: "s-3",
                acknowledgedBy: null,
                acknowledgedAt: null,
                confirmed: 0,
                total: 1,
                percent: 0,
                status: "PENDING",
                acknowledgmentStatus: "PENDING",
                matchedCount: 1,
                students: [
                  {
                    id: "s-3",
                    name: "Meera Patel",
                    email: "meera@example.com",
                    status: "PENDING",
                    confirmedAt: null,
                    isLeader: true,
                    acknowledgedBy: null,
                    joinedAfterAcknowledgment: false,
                  },
                ],
              },
            ],
            ungrouped: [],
          },
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/admin/assignments/a-grp"]}>
      <App />
    </MemoryRouter>
  );

  expect(await screen.findByText("2/3")).toBeVisible();
  expect(screen.getByText(/Acknowledged by/i)).toHaveTextContent("Asha Verma");
  expect(screen.getByText("Joined after ack")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: /Pending/ }));

  expect(getSpy).toHaveBeenCalledWith(
    "/admin/assignments/a-grp/report?status=PENDING",
    expect.anything()
  );
  expect(await screen.findByText("Meera Patel")).toBeVisible();
  // Summary stays unfiltered at 2/3!
  expect(screen.getByText("2/3")).toBeVisible();
  expect(screen.getByText(/summary above is unfiltered/i)).toBeVisible();
});