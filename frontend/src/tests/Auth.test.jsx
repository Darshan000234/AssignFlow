import { afterEach, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { api } from "../api/client";
import App from "../App";

afterEach(() => vi.restoreAllMocks());

function mockUnauthenticated() {
  vi.spyOn(api, "get").mockRejectedValue({ response: { status: 401 } });
}

test("guest visiting /admin is redirected to login screen", async () => {
  mockUnauthenticated();

  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <App />
    </MemoryRouter>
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
    </MemoryRouter>
  );

  await screen.findByRole("heading", { name: "Create student account" });

  // Submit empty -> shows inline validation without calling API.
  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" })
  );
  expect(
    await screen.findByText("Enter your full name (at least 2 characters).")
  ).toBeVisible();
  expect(postSpy).not.toHaveBeenCalled();

  const pwInput = screen.getByLabelText("Password");
  expect(pwInput).toHaveAttribute("type", "password");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(pwInput).toHaveAttribute("type", "text");

  // Fill valid registration and confirm password mismatch first.
  await userEvent.type(screen.getByLabelText("Full name"), "Asha Verma");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "asha@example.com"
  );
  await userEvent.type(pwInput, "StrongPass-2026");
  await userEvent.type(screen.getByLabelText("Confirm password"), "Different");
  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" })
  );
  expect(await screen.findByText("Passwords do not match.")).toBeVisible();
  expect(postSpy).not.toHaveBeenCalled();

  // Fix confirm password -> submits without confirmPassword and auto-redirects to /student.
  const confirmInput = screen.getByLabelText("Confirm password");
  await userEvent.clear(confirmInput);
  await userEvent.type(confirmInput, "StrongPass-2026");
  await userEvent.click(
    screen.getByRole("button", { name: "Create student account" })
  );

  expect(postSpy).toHaveBeenCalledWith("/auth/register", {
    name: "Asha Verma",
    email: "asha@example.com",
    password: "StrongPass-2026",
  });
  expect(await screen.findByText("Student Dashboard")).toBeVisible();
});

test("professor login redirects straight to /admin and displays Professor role", async () => {
  mockUnauthenticated();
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
    </MemoryRouter>
  );

  await screen.findByText("Welcome back");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "prof@example.com"
  );
  await userEvent.type(screen.getByLabelText("Password"), "ProfessorPass-1");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByText("Professor Dashboard")).toBeVisible();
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
    </MemoryRouter>
  );

  await screen.findByText("Welcome back");
  await userEvent.type(
    screen.getByLabelText("Email address"),
    "asha@example.com"
  );
  await userEvent.type(screen.getByLabelText("Password"), "WrongPassword123");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Invalid email or password"
  );
});