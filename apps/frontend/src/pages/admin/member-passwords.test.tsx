import { Theme } from "@radix-ui/themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import {
  getAdminMemberUsers,
  updateMemberPassword,
  type AdminMemberUser,
} from "@/api/admin-users";

import MemberPasswords from "./member-passwords";

vi.mock("@/api/admin-users", () => ({
  getAdminMemberUsers: vi.fn(),
  updateMemberPassword: vi.fn(),
}));

const alex: AdminMemberUser = {
  id: "fixture-alex",
  name: "Alex Example",
  email: "alex@example.test",
  role: "member",
};

const sam: AdminMemberUser = {
  id: "fixture-sam",
  name: "Sam Example",
  email: "sam@example.test",
  role: "member",
};

const fixturePassword = "FixturePassword9!";

const renderPage = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Theme>
          <MemberPasswords />
        </Theme>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const memberSelect = () => screen.findByRole("combobox", { name: "Member" });
const newPassword = () => screen.getByLabelText(/^New password$/);
const confirmPassword = () => screen.getByLabelText(/^Confirm password$/);
const updateButton = () => screen.getByRole("button", { name: "Update password" });

const enterPasswords = (password: string, confirmation = password) => {
  fireEvent.change(newPassword(), { target: { value: password } });
  fireEvent.change(confirmPassword(), { target: { value: confirmation } });
};

beforeEach(() => {
  vi.mocked(getAdminMemberUsers).mockReset().mockResolvedValue([alex, sam]);
  vi.mocked(updateMemberPassword).mockReset().mockResolvedValue({ ok: true, user: alex });
});

test("shows a named page and Orders link while the member list loads, then explains an empty list", async () => {
  let resolveMembers: (users: AdminMemberUser[]) => void = () => {};
  vi.mocked(getAdminMemberUsers).mockImplementation(
    () => new Promise((resolve) => { resolveMembers = resolve; }),
  );

  renderPage();

  expect(screen.getByRole("heading", { name: "Member passwords" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/");
  expect(screen.getByText("Loading members…")).toBeInTheDocument();

  await act(async () => resolveMembers([]));
  expect(await screen.findByText("No member accounts found.")).toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Member" })).not.toBeInTheDocument();
});

test("allows retrying a failed member list request", async () => {
  vi.mocked(getAdminMemberUsers).mockRejectedValueOnce(new Error("Member list unavailable."));
  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load member accounts.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await memberSelect()).toHaveValue("");
  expect(getAdminMemberUsers).toHaveBeenCalledTimes(2);
});

test("labels the password controls and clears and remasks drafts when selecting a different member", async () => {
  renderPage();
  const member = await memberSelect();
  expect(newPassword()).toBeDisabled();
  expect(confirmPassword()).toBeDisabled();

  fireEvent.change(member, { target: { value: alex.id } });
  enterPasswords(fixturePassword);
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(newPassword()).toHaveAttribute("type", "text");
  expect(confirmPassword()).toHaveAttribute("type", "password");
  expect(screen.getByRole("button", { name: "Hide password" })).toBeInTheDocument();

  fireEvent.change(member, { target: { value: sam.id } });

  expect(newPassword()).toHaveValue("");
  expect(confirmPassword()).toHaveValue("");
  expect(newPassword()).toHaveAttribute("type", "password");
  expect(updateMemberPassword).not.toHaveBeenCalled();
});

test("blocks short and mismatched passwords before submitting the selected member and clearing the fields", async () => {
  renderPage();
  fireEvent.change(await memberSelect(), { target: { value: alex.id } });

  enterPasswords("🪻".repeat(7));
  fireEvent.click(updateButton());
  expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
  expect(newPassword()).toHaveFocus();
  expect(newPassword()).toHaveAccessibleDescription("Password must be at least 8 characters.");

  enterPasswords(fixturePassword, "DifferentPassword9!");
  fireEvent.click(updateButton());
  expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
  expect(confirmPassword()).toHaveFocus();
  expect(updateMemberPassword).not.toHaveBeenCalled();

  enterPasswords(fixturePassword);
  fireEvent.click(updateButton());

  expect(await screen.findByText("Alex Example’s password was updated.")).toBeInTheDocument();
  expect(updateMemberPassword).toHaveBeenCalledTimes(1);
  expect(vi.mocked(updateMemberPassword).mock.calls[0][0]).toEqual({
    userId: alex.id,
    password: fixturePassword,
    passwordConfirm: fixturePassword,
  });
  expect(newPassword()).toHaveValue("");
  expect(confirmPassword()).toHaveValue("");
});

test("prevents double submission and announces a server error beside the form", async () => {
  let rejectUpdate: (error: Error) => void = () => {};
  vi.mocked(updateMemberPassword).mockImplementation(
    () => new Promise((_resolve, reject) => { rejectUpdate = reject; }),
  );
  renderPage();
  const member = await memberSelect();
  fireEvent.change(member, { target: { value: alex.id } });
  enterPasswords(fixturePassword);
  fireEvent.click(updateButton());

  await waitFor(() => expect(updateMemberPassword).toHaveBeenCalledTimes(1));
  expect(member).toBeDisabled();
  expect(newPassword()).toHaveAttribute("readonly");
  expect(confirmPassword()).toHaveAttribute("readonly");
  expect(screen.getByRole("button", { name: "Updating password…" })).toHaveAttribute("aria-disabled", "true");
  fireEvent.submit(newPassword().closest("form")!);
  expect(updateMemberPassword).toHaveBeenCalledTimes(1);

  await act(async () => rejectUpdate(new Error("Password update unavailable.")));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t update the password. Try again.");
  expect(updateButton()).toBeEnabled();
});
