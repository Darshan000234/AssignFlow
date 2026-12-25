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

const memberSession = {
  user: {
    id: "stu-2",
    name: "Ravi Kumar",
    email: "ravi@example.com",
    role: "STUDENT",
  },
  roleLabel: "Student",
  redirectTo: "/student",
};

const baseCourse = { id: "c-1", code: "CS301", title: "Database Systems" };

function buildGroupAssignment({
  isLeader,
  acknowledged = false,
  late = false,
  joinedAfter = false,
}) {
  const ackTime = late
    ? "2026-12-26T12:00:00.000Z"
    : "2026-12-24T12:00:00.000Z";
  return {
    id: "a-grp",
    courseId: "c-1",
    title: "Schema Design Milestone",
    description: "Upload team ER schema and keys.",
    dueAt: "2026-12-25T12:00:00.000Z",
    oneDriveUrl: "https://onedrive.live.com/?cid=demo-placeholder",
    audience: "GROUPS",
    submissionType: "GROUP",
    course: baseCourse,
    professor: { name: "Professor Rao" },
    mySubmission: {
      status: acknowledged ? (late ? "LATE" : "ACKNOWLEDGED") : "PENDING",
      confirmedAt: acknowledged ? ackTime : null,
      isAcknowledged: acknowledged,
      acknowledgedBy: acknowledged ? { id: "stu-1", name: "Asha Verma" } : null,
      joinedAfterAcknowledgment: acknowledged && joinedAfter,
    },
    myGroup: {
      id: "g-1",
      name: "Schema Builders",
      isLeader,
      leader: { id: "stu-1", name: "Asha Verma" },
      members: [
        {
          id: "stu-1",
          name: "Asha Verma",
          email: "asha@example.com",
          joinedAt: "2026-12-01T00:00:00.000Z",
          isLeader: true,
          joinedAfterAcknowledgment: false,
        },
        {
          id: "stu-2",
          name: "Ravi Kumar",
          email: "ravi@example.com",
          joinedAt: "2026-12-05T00:00:00.000Z",
          isLeader: false,
          joinedAfterAcknowledgment: false,
        },
        {
          id: "stu-3",
          name: "Neha Joshi",
          email: "neha@example.com",
          joinedAt: "2026-12-24T18:00:00.000Z",
          isLeader: false,
          joinedAfterAcknowledgment: acknowledged,
        },
      ],
    },
  };
}

test("completes individual submission via two-step modal and respects cancel", async () => {
  let confirmed = false;
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: studentSession };
    if (path === "/assignments/a-ind") {
      return {
        data: {
          assignment: {
            id: "a-ind",
            courseId: "c-1",
            title: "ER Diagram",
            description: "Submit individual ER diagram.",
            dueAt: "2030-01-10T10:00:00.000Z",
            oneDriveUrl: "https://1drv.ms/f/demo",
            audience: "ALL",
            submissionType: "INDIVIDUAL",
            course: baseCourse,
            professor: { name: "Professor Rao" },
            mySubmission: {
              status: confirmed ? "CONFIRMED" : "PENDING",
              confirmedAt: confirmed ? "2026-12-25T10:00:00.000Z" : null,
              isAcknowledged: confirmed,
              acknowledgedBy: null,
              joinedAfterAcknowledgment: false,
            },
            myGroup: null,
          },
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  const putSpy = vi.spyOn(api, "put").mockImplementation(async () => {
    confirmed = true;
    return { data: { confirmation: { status: "CONFIRMED" } } };
  });

  render(
    <MemoryRouter initialEntries={["/student/assignments/a-ind"]}>
      <App />
    </MemoryRouter>,
  );

  // Cancel does not call API.
  await userEvent.click(
    await screen.findByRole("button", { name: "Yes, I have submitted" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(putSpy).not.toHaveBeenCalled();

  // Confirm calls PUT once and refreshes UI to Confirmed.
  await userEvent.click(
    screen.getByRole("button", { name: "Yes, I have submitted" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm submission" }),
  );

  expect(putSpy).toHaveBeenCalledTimes(1);
  expect(putSpy).toHaveBeenCalledWith("/assignments/a-ind/confirmation", {
    confirmed: true,
  });
  expect(await screen.findByText("Submission confirmed")).toBeVisible();
});

test("allows group leader to acknowledge via two-step modal and shows late-joiner badge", async () => {
  let acked = false;
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: studentSession };
    if (path === "/assignments/a-grp") {
      return {
        data: {
          assignment: buildGroupAssignment({
            isLeader: true,
            acknowledged: acked,
          }),
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  const putSpy = vi.spyOn(api, "put").mockImplementation(async () => {
    acked = true;
    return { data: { confirmation: { status: "ACKNOWLEDGED" } } };
  });

  render(
    <MemoryRouter initialEntries={["/student/assignments/a-grp"]}>
      <App />
    </MemoryRouter>,
  );

  await userEvent.click(
    await screen.findByRole("button", { name: "Acknowledge group submission" }),
  );
  const dialog = screen.getByRole("dialog");

  expect(within(dialog).getByText(/3 members/)).toBeVisible();

  await userEvent.click(
    screen.getByRole("button", { name: "Confirm group acknowledgment" }),
  );

  expect(putSpy).toHaveBeenCalledWith("/assignments/a-grp/confirmation", {
    confirmed: true,
  });
  expect(
    await screen.findByText("Group submission acknowledged"),
  ).toBeVisible();
  expect(screen.getByText("Joined after ack")).toBeVisible();
});

test("shows read-only state to non-leader members and displays late-joiner notice when applicable", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: memberSession };
    if (path === "/assignments/a-grp") {
      return {
        data: {
          assignment: buildGroupAssignment({
            isLeader: false,
            acknowledged: false,
          }),
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/student/assignments/a-grp"]}>
      <App />
    </MemoryRouter>,
  );

  const leaderNotice = await screen.findByText(/Only your group leader/i);

  expect(leaderNotice).toBeVisible();

  expect(leaderNotice).toHaveTextContent("Asha Verma");
  expect(
    screen.queryByRole("button", { name: "Acknowledge group submission" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Yes, I have submitted" }),
  ).not.toBeInTheDocument();
});

test("shows backend rejection cleanly and lets user check saved status without resending PUT", async () => {
  const getSpy = vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: studentSession };
    if (path === "/assignments/a-grp") {
      return {
        data: {
          assignment: buildGroupAssignment({
            isLeader: true,
            acknowledged: false,
          }),
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  const putSpy = vi.spyOn(api, "put").mockRejectedValue({
    response: {
      status: 403,
      data: {
        error: {
          code: "LEADER_ONLY",
          message:
            "Only your group leader (Asha Verma) can acknowledge this submission.",
        },
      },
    },
  });

  render(
    <MemoryRouter initialEntries={["/student/assignments/a-grp"]}>
      <App />
    </MemoryRouter>,
  );

  await userEvent.click(
    await screen.findByRole("button", { name: "Acknowledge group submission" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm group acknowledgment" }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Only your group leader (Asha Verma) can acknowledge this submission.",
  );

  const getsBeforeCheck = getSpy.mock.calls.length;
  await userEvent.click(
    screen.getByRole("button", { name: "Check saved status" }),
  );

  expect(putSpy).toHaveBeenCalledTimes(1);
  expect(getSpy.mock.calls.length).toBe(getsBeforeCheck + 1);
});

test("surfaces late acknowledgment status with actor and completion note", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") return { data: memberSession };
    if (path === "/assignments/a-grp") {
      return {
        data: {
          assignment: buildGroupAssignment({
            isLeader: false,
            acknowledged: true,
            late: true,
            joinedAfter: true,
          }),
        },
      };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/student/assignments/a-grp"]}>
      <App />
    </MemoryRouter>,
  );

  expect(
    await screen.findByText("Acknowledged after deadline (Late)"),
  ).toBeVisible();
  expect(
    screen.getByText(/Late records still count toward completion/i),
  ).toBeVisible();
  expect(
    screen.getByText(/this does not record a personal submission from you/i),
  ).toBeVisible();
});
