import { afterEach, expect, test, vi } from "vitest";

import { render, screen, waitFor } from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import { MemoryRouter } from "react-router-dom";

import { api } from "../api/client";

import App from "../App";

import { ConfirmModal } from "../components/ConfirmModal";

afterEach(() => vi.restoreAllMocks());

const task = {
  id: "a1",
  courseId: "c-1",
  title: "Database design",
  description: "Draw an ER diagram",
  oneDriveUrl: "https://1drv.ms/f/demo",
  audience: "ALL",
  submissionType: "INDIVIDUAL",
  dueAt: "2020-01-10T09:30:55Z",
};

// jsdom does not implement all native dialog methods.

HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};

HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
};

test("a guest cannot open the professor dashboard", async () => {
  vi.spyOn(api, "get").mockRejectedValue({
    response: { status: 401 },
  });

  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <App />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Welcome back")).toBeVisible();

  expect(api.get).toHaveBeenCalledTimes(1);
});

test("a student opening /admin gets student data only", async () => {
  const data = {
    "/auth/me": {
      user: {
        id: "stu-1",
        name: "Ravi",
        email: "ravi@example.com",
        role: "STUDENT",
      },
      roleLabel: "Student",
      redirectTo: "/student",
    },

    "/courses": {
      courses: [],
    },

    "/invitations": {
      invitations: [],
    },
  };

  const getSpy = vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (Object.hasOwn(data, path)) {
      return { data: data[path] };
    }

    throw new Error(`Unexpected GET ${path}`);
  });

  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <App />
    </MemoryRouter>,
  );

  expect(
    await screen.findByRole("button", {
      name: "My Student ID",
    }),
  ).toBeVisible();

  expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute(
    "href",
    "/student",
  );

  await waitFor(() => {
    expect(getSpy.mock.calls.some(([path]) => path === "/courses")).toBe(true);

    expect(getSpy.mock.calls.some(([path]) => path === "/invitations")).toBe(
      true,
    );
  });

  expect(getSpy.mock.calls.some(([path]) => path.startsWith("/admin"))).toBe(
    false,
  );
});

test("cancel does not save a confirmation", async () => {
  const close = vi.fn();

  vi.spyOn(api, "put").mockResolvedValue({});

  render(
    <ConfirmModal
      title="Confirm submission"
      description={task.title}
      confirmLabel="Confirm submission"
      onConfirm={() =>
        api.put(`/assignments/${task.id}/confirmation`, { confirmed: true })
      }
      onCheckStatus={vi.fn()}
      close={close}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(close).toHaveBeenCalledOnce();

  expect(api.put).not.toHaveBeenCalled();
});

test("a failed confirmation allows a status check without resending", async () => {
  const close = vi.fn();
  const reload = vi.fn();

  vi.spyOn(api, "put").mockRejectedValue(new Error("Timeout"));

  render(
    <ConfirmModal
      title="Confirm submission"
      description={task.title}
      confirmLabel="Confirm submission"
      onConfirm={() =>
        api.put(`/assignments/${task.id}/confirmation`, { confirmed: true })
      }
      onCheckStatus={reload}
      close={close}
    />,
  );

  await userEvent.click(
    screen.getByRole("button", {
      name: "Confirm submission",
    }),
  );

  expect(api.put).toHaveBeenCalledWith("/assignments/a1/confirmation", {
    confirmed: true,
  });

  expect(await screen.findByRole("alert")).toHaveTextContent("Timeout");

  await userEvent.click(
    screen.getByRole("button", { name: "Check saved status" }),
  );

  expect(close).toHaveBeenCalledOnce();

  expect(reload).toHaveBeenCalledOnce();

  expect(api.put).toHaveBeenCalledOnce();
});

test("editing an overdue assignment sends only the changed title", async () => {
  const overdueTask = {
    ...task,
    targets: [],
    hasActivity: false,
    stats: {
      total: 0,
      completed: 0,
      confirmed: 0,
      late: 0,
      pending: 0,
      overdue: 0,
      percent: null,
    },
  };

  const data = {
    "/auth/me": {
      user: {
        id: "prof-1",
        name: "Rao",
        email: "rao@example.com",
        role: "ADMIN",
      },
      roleLabel: "Professor",
      redirectTo: "/admin",
    },
    "/admin/courses/c-1": {
      course: {
        id: "c-1",
        code: "CS301",
        title: "Database Systems",
        description: "",
        joinCode: "DBS3X7K9",
        studentCount: 0,
        groupCount: 0,
        assignmentCount: 1,
      },
      students: [],
      groups: [],
      assignments: [overdueTask],
    },
  };

  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (Object.hasOwn(data, path)) {
      return { data: data[path] };
    }
    throw new Error(`Unexpected GET ${path}`);
  });

  vi.spyOn(api, "patch").mockResolvedValue({});

  render(
    <MemoryRouter initialEntries={["/admin/courses/c-1"]}>
      <App />
    </MemoryRouter>,
  );

  await userEvent.click(await screen.findByRole("button", { name: "Edit" }));

  await userEvent.type(screen.getByLabelText("Title"), " II");

  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

  expect(api.patch).toHaveBeenCalledTimes(1);

  expect(api.patch).toHaveBeenCalledWith("/admin/assignments/a1", {
    title: "Database design II",
  });
});
