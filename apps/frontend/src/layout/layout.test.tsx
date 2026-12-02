import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router";

import { useAuth } from "@/auth/hooks/use-auth";

import Layout from "./layout";

vi.mock("@/auth/hooks/use-auth", () => ({ useAuth: vi.fn() }));

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterAll(() => vi.unstubAllGlobals());

const workspace = (url = "/") => {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Layout>
          <Routes>
            <Route path="/" element={(
              <main tabIndex={-1} aria-label="Orders">
                <Link to="?view=overdue">Overdue</Link>
                <Link to="/order/synthetic">Open order</Link>
              </main>
            )} />
            <Route path="/order/:orderId" element={(
              <main tabIndex={-1} aria-label="Order detail">
                <Link to="/">All orders</Link>
              </main>
            )} />
            <Route path="/invoice-preview" element={<main tabIndex={-1}>Invoice preview</main>} />
            <Route path="/admin/member-passwords" element={<main tabIndex={-1}>Member passwords</main>} />
          </Routes>
        </Layout>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    isAuthed: true,
    isAdmin: false,
    loading: false,
    user: null,
    logout: vi.fn(),
  });
});

test("allows skipping the header and moves focus to a newly opened staff page", () => {
  workspace();
  fireEvent.click(screen.getByRole("link", { name: "Skip to main content" }));
  expect(screen.getByRole("main", { name: "Orders" })).toHaveFocus();

  fireEvent.click(screen.getByRole("link", { name: "Open order" }));
  expect(screen.getByRole("main", { name: "Order detail" })).toHaveFocus();
});

test("keeps focus in place when a query-only filter changes", () => {
  workspace();
  const filter = screen.getByRole("link", { name: "Overdue" });
  filter.focus();
  fireEvent.click(filter);

  expect(filter).toHaveFocus();
});

test("staff can use the skip link on the invoice preview", () => {
  workspace("/invoice-preview");
  fireEvent.click(screen.getByRole("link", { name: "Skip to main content" }));
  expect(screen.getByRole("main")).toHaveTextContent("Invoice preview");
  expect(screen.getByRole("main")).toHaveFocus();
});

test("administrators can use the staff skip link on Member passwords", () => {
  vi.mocked(useAuth).mockReturnValue({
    isAuthed: true,
    isAdmin: true,
    loading: false,
    user: null,
    logout: vi.fn(),
  });
  workspace("/admin/member-passwords");
  fireEvent.click(screen.getByRole("link", { name: "Skip to main content" }));
  expect(screen.getByRole("main")).toHaveFocus();
});

test("the account menu hands focus to Member passwords after navigation", async () => {
  vi.mocked(useAuth).mockReturnValue({
    isAuthed: true,
    isAdmin: true,
    loading: false,
    user: null,
    logout: vi.fn(),
  });
  workspace();
  const trigger = screen.getByRole("button", { name: /Account menu/ });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Member passwords" }));

  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  expect(screen.getByRole("main")).toHaveTextContent("Member passwords");
  await waitFor(() => expect(screen.getByRole("main")).toHaveFocus());
});
