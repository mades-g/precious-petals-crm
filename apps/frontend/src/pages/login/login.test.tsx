import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import Login from "./login";
import { login } from "@/services/pb/client";

vi.mock("@/services/pb/client", () => ({
  login: vi.fn(),
}));

type LoginResponse = Awaited<ReturnType<typeof login>>;

const mockLoginResponse = {} as LoginResponse;

const renderLogin = () => {
  const queryClient = new QueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <Login />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.mocked(login).mockReset();
  vi.mocked(login).mockResolvedValue(mockLoginResponse);
});

test("renders labelled fields that support password managers", () => {
  renderLogin();
  expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "username");
  expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
});

test("normalizes the email address on blur", () => {
  renderLogin();

  const emailInput = screen.getByLabelText("Email");

  fireEvent.change(emailInput, {
    target: { value: "  Test.User@Example.COM  " },
  });
  fireEvent.blur(emailInput);

  expect(emailInput).toHaveValue("test.user@example.com");
});

test("submits the email address in lowercase", async () => {
  renderLogin();

  fireEvent.change(
    screen.getByLabelText("Email"),
    { target: { value: " Test.User@Example.COM " } },
  );
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "secret" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

  await waitFor(() => {
    expect(login).toHaveBeenCalledWith("test.user@example.com", "secret");
  });
});

test("allows the password to be unmasked", () => {
  renderLogin();

  const passwordInput = screen.getByLabelText("Password");
  const toggleButton = screen.getByRole("button", { name: "Show password" });

  expect(passwordInput).toHaveAttribute("type", "password");

  fireEvent.click(toggleButton);
  expect(passwordInput).toHaveAttribute("type", "text");
  expect(toggleButton).toHaveAccessibleName("Hide password");

  fireEvent.click(toggleButton);
  expect(passwordInput).toHaveAttribute("type", "password");
});

test("shows a loading state while the login request is pending", async () => {
  let resolveLogin: () => void = () => {};

  vi.mocked(login).mockImplementation(
    () =>
      new Promise<LoginResponse>((resolve) => {
        resolveLogin = () => resolve(mockLoginResponse);
      }),
  );

  renderLogin();

  fireEvent.change(
    screen.getByLabelText("Email"),
    { target: { value: "test@example.com" } },
  );
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "secret" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Signing in..." })).toBeDisabled();
  });
  expect(screen.getByLabelText("Email")).toBeDisabled();
  expect(screen.getByLabelText("Password")).toBeDisabled();

  resolveLogin();

  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });
});

test("shows a generic sign-in error and allows a retry", async () => {
  vi.mocked(login).mockRejectedValueOnce(new Error("Internal authentication details"));
  renderLogin();

  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Check your email and password");
  expect(screen.queryByText("Internal authentication details")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toHaveValue("test@example.test");
  expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");

  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(login).toHaveBeenCalledTimes(2));
});
