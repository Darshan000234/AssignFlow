import {
  afterEach,
  expect,
  test,
  vi,
} from "vitest";

import {
  render,
  screen,
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import { MemoryRouter } from "react-router-dom";

import { api } from "../api/client";

import App from "../App";

import { Confirm } from "../Student";

afterEach(() => vi.restoreAllMocks());

const task = {
  id: "a1",
  title: "Database design",
  description: "Draw an ER diagram",
  oneDriveUrl: "https://1drv.ms/f/demo",
  audience: "ALL",
  dueAt: "2020-01-10T09:30:55Z",
};

// jsdom does not implement all native dialog methods.

HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};

HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
};

test(
  "a guest cannot open the professor dashboard",

  async () => {
    vi.spyOn(api, "get").mockRejectedValue({
      response: { status: 401 },
    });

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      await screen.findByText("Welcome back")
    ).toBeVisible();

    expect(api.get).toHaveBeenCalledTimes(1);
  }
);

test(
  "a student opening /admin gets student data only",

  async () => {
    const data = {
      "/auth/me": {
        user: {
          name: "Ravi",
          role: "STUDENT",
        },
      },

      "/assignments": {
        assignments: [],
      },

      "/groups/me/progress": {
        progress: null,
      },
    };

    vi.spyOn(api, "get").mockImplementation(
      async path => ({
        data: data[path],
      })
    );

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      await screen.findByText("My assignments")
    ).toBeVisible();

    expect(
      api.get.mock.calls.some(([path]) =>
        path.startsWith("/admin")
      )
    ).toBe(false);
  }
);

test(
  "cancel does not save a confirmation",

  async () => {
    const close = vi.fn();

    vi.spyOn(api, "put").mockResolvedValue({});

    render(
      <Confirm
        task={task}
        close={close}
        reload={vi.fn()}
      />
    );

    await userEvent.click(
      screen.getByText("Cancel")
    );

    expect(close).toHaveBeenCalledOnce();

    expect(api.put).not.toHaveBeenCalled();
  }
);

test(
  "a failed confirmation allows a status check without resending",

  async () => {
    const reload = vi.fn();

    vi.spyOn(api, "put").mockRejectedValue(
      new Error("Timeout")
    );

    render(
      <Confirm
        task={task}
        close={vi.fn()}
        reload={reload}
      />
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Confirm submission",
      })
    );

    expect(api.put).toHaveBeenCalledWith(
      "/assignments/a1/confirmation",
      { confirmed: true }
    );

    expect(
      await screen.findByRole("alert")
    ).toHaveTextContent("Timeout");

    await userEvent.click(
      screen.getByText("Check saved status")
    );

    expect(reload).toHaveBeenCalledOnce();

    expect(api.put).toHaveBeenCalledOnce();
  }
);

test(
  "editing an overdue assignment sends only the changed title",

  async () => {
    const data = {
      "/auth/me": {
        user: {
          name: "Rao",
          role: "ADMIN",
        },
      },

      "/assignments": {
        assignments: [task],
      },

      "/admin/groups": {
        groups: [],
      },
    };

    vi.spyOn(api, "get").mockImplementation(
      async path => ({
        data: data[path],
      })
    );

    vi.spyOn(api, "patch").mockResolvedValue({});

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );

    await userEvent.click(
      await screen.findByText("Edit")
    );

    await userEvent.type(
      screen.getByLabelText("Title"),
      " II"
    );

    await userEvent.click(
      screen.getByText("Save changes")
    );

    expect(api.patch).toHaveBeenCalledWith(
      "/admin/assignments/a1",
      {
        title: "Database design II",
      }
    );
  }
);