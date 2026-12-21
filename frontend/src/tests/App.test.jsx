import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { api } from "../api/client.js";
import App from "../App.jsx";

vi.mock("../api/client.js", () => ({ api: { get: vi.fn() } }));

it("shows a database failure and recovers on retry", async () => {
  const user = userEvent.setup();
  api.get.mockRejectedValueOnce({ response: { data: { database: "down" } } })
    .mockResolvedValueOnce({ data: { api: "up", database: "up" } });
  render(<App />);
  expect(await screen.findByText(/Check PostgreSQL/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Check again" }));
  expect(await screen.findByText("API and database connected")).toBeInTheDocument();
});

it("distinguishes an unavailable API from a database failure", async () => {
  api.get.mockRejectedValueOnce(new Error("Network error"));
  render(<App />);
  expect(await screen.findByText(/Cannot reach the API/)).toBeInTheDocument();
});
