import { afterEach, expect, test, vi } from "vitest";
import { render, screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter,useLocation  } from "react-router-dom";
import { api } from "../api/client";
import App from "../App";

afterEach(() => vi.restoreAllMocks());

function mockUnauthenticated() {
  vi.spyOn(api, "get").mockRejectedValue({ response: { status: 401 } });
}

function LocationProbe() {
  const location = useLocation();

  return (
    <span data-testid="current-location">
      {location.pathname}
    </span>
  );
}

test("guest visiting /admin is redirected to login screen", async () => {
  mockUnauthenticated();

  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <App />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Welcome back")).toBeVisible();
});

test("register validates fields inline, rejects UTF-8 overflow, toggles password, and auto-logs in", async () => {
  mockUnauthenticated();
  const postSpy = vi.spyOn(api, "post").mockResolvedValue({
    data: {
      user: {
        id: "u-1",
        name: "Asha Verma",
        email: "asha@example.com",
        role: "STUDENT",
      },
      roleLabel: "Student",
      redirectTo: "/student",
    },
  });

  render(
    <MemoryRouter initialEntries={["/register"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );

  await screen.findByRole("heading", { name: "Create student account" });

  // Submit empty -> shows inline validation without calling API.
  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" }),
  );
  expect(
    await screen.findByText("Enter your full name (at least 2 characters)."),
  ).toBeVisible();
  expect(postSpy).not.toHaveBeenCalled();

  const pwInput = screen.getByLabelText("Password");
  expect(pwInput).toHaveAttribute("type", "password");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(pwInput).toHaveAttribute("type", "text");

  // Fill valid name and email.
  await userEvent.type(screen.getByLabelText("Full name"), "Asha Verma");

  await userEvent.type(
    screen.getByLabelText("Email address"),
    "asha@example.com",
  );

  const confirmInput = screen.getByLabelText("Confirm password");

  // Verify UTF-8 password overflow: 37 characters = 74 bytes.
  const overflowPassword = "é".repeat(37);

  await userEvent.type(pwInput, overflowPassword);
  await userEvent.type(confirmInput, overflowPassword);

  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" }),
  );

  expect(
    await screen.findByText("Password cannot exceed 72 UTF-8 bytes."),
  ).toBeVisible();

  expect(postSpy).not.toHaveBeenCalled();

  // Clear invalid passwords.
  await userEvent.clear(pwInput);
  await userEvent.clear(confirmInput);

  // Verify password mismatch validation.
  await userEvent.type(pwInput, "StrongPass-2026");
  await userEvent.type(confirmInput, "Different");

  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" }),
  );

  expect(await screen.findByText("Passwords do not match.")).toBeVisible();

  expect(postSpy).not.toHaveBeenCalled();

  // Fix confirm password and verify automatic login.
  await userEvent.clear(confirmInput);
  await userEvent.type(confirmInput, "StrongPass-2026");

  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" }),
  );
  expect(postSpy).toHaveBeenCalledTimes(1);
  expect(postSpy).toHaveBeenCalledWith("/auth/register", {
    name: "Asha Verma",
    email: "asha@example.com",
    password: "StrongPass-2026",
  });
  expect(
    await screen.findByRole("button", { name: "My Student ID" }),
  ).toBeVisible();

  expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute(
    "href",
    "/student",
  );

  await waitFor(() => {
  expect(screen.getByTestId("current-location"))
    .toHaveTextContent(/^\/student$/);
});
}, 15000);

test("professor login redirects straight to /admin and displays Professor role", async () => {
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path === "/auth/me") {
      throw { response: { status: 401 } };
    }
    if (path === "/admin/courses") {
      return { data: { courses: [] } };
    }
    throw new Error(`Unexpected GET ${path}`);
  });
  vi.spyOn(api, "post").mockResolvedValue({
    data: {
      user: {
        id: "p-1",
        name: "Professor Rao",
        email: "prof@example.com",
        role: "ADMIN",
      },
      roleLabel: "Professor",
      redirectTo: "/admin",
    },
  });

  render(
    <MemoryRouter initialEntries={["/login"]}>
      <App />
    </MemoryRouter>,
  );

  await screen.findByText("Welcome back");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "prof@example.com",
  );
  await userEvent.type(screen.getByLabelText("Password"), "ProfessorPass-1");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
    await screen.findByRole("heading", { name: "Courses taught" })
  ).toBeVisible();
  expect(screen.getAllByText("Professor").length).toBeGreaterThanOrEqual(1);
});

test("login shows clear alert when credentials are rejected", async () => {
  mockUnauthenticated();
  vi.spyOn(api, "post").mockRejectedValue({
    response: {
      status: 401,
      data: { error: { message: "Invalid email or password" } },
    },
  });

  render(
    <MemoryRouter initialEntries={["/login"]}>
      <App />
    </MemoryRouter>,
  );

  await screen.findByText("Welcome back");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "asha@example.com",
  );
  await userEvent.type(screen.getByLabelText("Password"), "WrongPassword123");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Invalid email or password",
  );
});
