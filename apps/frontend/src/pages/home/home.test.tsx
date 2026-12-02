import { Theme } from "@radix-ui/themes";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";

import { getCustomers, type NormalisedCustomer } from "@/api/get-customers";
import { getReadyContactedOrderIds } from "@/api/get-ready-contacted-orders";
import { getReadyPaymentBalances } from "@/api/order-payments";
import { useAuth } from "@/auth/hooks/use-auth";

import Home from "./home";

vi.mock("@/api/get-customers", () => ({ getCustomers: vi.fn() }));
vi.mock("@/api/get-ready-contacted-orders", () => ({
  READY_CONTACT_QUERY_KEY: ["orders", "ready-contacted"],
  getReadyContactedOrderIds: vi.fn(),
}));
vi.mock("@/api/order-payments", () => ({ getReadyPaymentBalances: vi.fn() }));
vi.mock("@/auth/hooks/use-auth", () => ({ useAuth: vi.fn() }));

const customer = (
  orderNo: number,
  displayName: string,
  orderStatus: NonNullable<NormalisedCustomer["orderDetails"]>["orderStatus"],
  paymentStatus: NonNullable<NormalisedCustomer["orderDetails"]>["paymentStatus"],
) =>
  ({
    customerId: `customer-${orderNo}`,
    displayName,
    email: `${displayName.split(" ")[0].toLowerCase()}@example.test`,
    phoneNumber: orderNo === 1024 ? "+44 7700 900100" : "",
    orderDetails: {
      orderId: `order-${orderNo}`,
      orderNo,
      orderStatus,
      paymentStatus,
    },
  }) as NormalisedCustomer;

const fixtures = [
  customer(1024, "Avery Example", "draft", "waiting_first_deposit"),
  customer(1023, "Jordan Example", "to_choose", "first_deposit_paid"),
  customer(1022, "Sam Example", "ready", "final_balance_paid"),
];

const renderHome = (url = "/") => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={queryClient}>
        <Theme>
          <Home />
        </Theme>
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

beforeEach(() => {
  vi.mocked(getCustomers).mockResolvedValue(fixtures);
  vi.mocked(getReadyContactedOrderIds).mockResolvedValue([]);
  vi.mocked(getReadyPaymentBalances).mockResolvedValue({});
  vi.mocked(useAuth).mockReturnValue({
    isAuthed: true,
    isAdmin: true,
    user: null,
    loading: false,
    logout: vi.fn(),
  });
});

test("shows a single search and the order actions while loading", () => {
  vi.mocked(getCustomers).mockImplementationOnce(() => new Promise(() => {}));
  renderHome();

  expect(screen.getByRole("heading", { name: "Orders" })).toBeInTheDocument();
  expect(screen.getAllByRole("searchbox")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "New order" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Export XLSX" })).toBeEnabled();
  expect(screen.getByText("Loading orders…")).toBeInTheDocument();
});

test("filters within the selected view and exposes a direct order link", async () => {
  renderHome("/?view=awaiting");
  const search = screen.getByRole("searchbox", { name: "Search orders" });
  const avery = await screen.findByRole("link", { name: "Open order #1024" });
  expect(avery).toHaveAttribute("href", "/order/order-1024");
  expect(screen.getByRole("link", { name: "Record first deposit for order #1024" }))
    .toHaveAttribute("href", "/order/order-1024#order-next");
  expect(screen.queryByRole("link", { name: "Open order #1022" })).not.toBeInTheDocument();

  for (const value of ["#1024", "AVERY EXAMPLE", "avery@example.test", "07700 900100"]) {
    fireEvent.change(search, { target: { value } });
    expect(screen.getByRole("link", { name: "Open order #1024" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open order #1023" })).not.toBeInTheDocument();
  }

  fireEvent.change(search, { target: { value: "Sam" } });
  expect(screen.getByRole("heading", { name: "No matching orders" })).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("0 orders. No matching orders.");
  fireEvent.click(within(screen.getByRole("search")).getByRole("button", { name: "Clear search" }));
  expect(search).toHaveFocus();
  expect(screen.getByRole("link", { name: "Open order #1023" })).toBeInTheDocument();

  fireEvent.change(search, { target: { value: "Avery" } });
  expect(screen.getByRole("status")).toHaveTextContent("1 order");
  fireEvent.keyDown(search, { key: "Escape" });
  expect(search).toHaveFocus();
  expect(search).toHaveValue("");
  expect(screen.getByRole("status")).toHaveTextContent("2 orders");
});

test.each([false, true])("updates views and search immediately with reduced motion set to %s", async (reducedMotion) => {
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
  try {
    renderHome();
    const table = await screen.findByRole("table", { name: "Orders" });
    const content = table.parentElement!;
    const results = content.parentElement!;
    const naturalHeight = () => table.querySelectorAll("tbody tr").length * 60;
    let visibleHeight: number | undefined;
    const cancel = vi.fn(() => { visibleHeight = undefined; });
    const animate = vi.fn().mockReturnValue({ cancel, playState: "running" });
    results.animate = animate;
    vi.spyOn(content, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, 500, naturalHeight()),
    );
    vi.spyOn(results, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, 500, visibleHeight ?? naturalHeight()),
    );

    const search = screen.getByRole("searchbox", { name: "Search orders" });
    fireEvent.change(search, { target: { value: "Example" } });
    expect(animate).not.toHaveBeenCalled();

    const awaiting = screen.getByRole("link", { name: /Awaiting choice or deposit/ });
    awaiting.focus();
    fireEvent.click(awaiting);
    expect(awaiting).toHaveFocus();
    expect(search).toHaveValue("Example");
    expect(screen.getByRole("status")).toHaveTextContent("2 orders");

    search.focus();
    visibleHeight = reducedMotion ? undefined : 150;
    fireEvent.change(search, { target: { value: "Avery" } });
    expect(screen.getByRole("status")).toHaveTextContent("1 order");
    expect(screen.queryByRole("link", { name: "Open order #1023" })).not.toBeInTheDocument();

    visibleHeight = reducedMotion ? undefined : 90;
    fireEvent.change(search, { target: { value: "Aver" } });
    expect(screen.getByRole("status")).toHaveTextContent("1 order");
    expect(animate).toHaveBeenCalledTimes(reducedMotion ? 0 : 2);

    fireEvent.keyDown(search, { key: "Escape" });
    expect(search).toHaveFocus();
    expect(search).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent("2 orders");
    expect(screen.getByRole("link", { name: "Open order #1023" })).toBeInTheDocument();

    if (reducedMotion) {
      expect(animate).not.toHaveBeenCalled();
    } else {
      expect(animate.mock.calls.map(([keyframes]) => keyframes)).toEqual([
        [{ height: "180px", opacity: 0.9 }, { height: "120px", opacity: 1 }],
        [{ height: "150px", opacity: 1 }, { height: "60px", opacity: 1 }],
        [{ height: "90px", opacity: 1 }, { height: "120px", opacity: 1 }],
      ]);
      expect(cancel).toHaveBeenCalledTimes(2);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

test("only shows ready orders without a saved customer contact", async () => {
  vi.mocked(getReadyContactedOrderIds).mockResolvedValueOnce(["order-1022"]);
  renderHome("/?view=ready-to-contact");

  expect(await screen.findByText("All ready orders have a recorded customer contact.")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Open order #1022" })).not.toBeInTheDocument();
});

test("shows the saved paperweight summary on its order row", async () => {
  const [avery] = fixtures;
  const order = avery.orderDetails!;
  vi.mocked(getCustomers).mockResolvedValueOnce([{
    ...avery,
    orderDetails: {
      ...order,
      paperWeightOrder: {
        colId: "order_paperweight_items",
        paperWeightId: "paperweight-1024",
        created: order.created,
        updated: order.updated,
        price: 200,
        quantity: 2,
        paperweightReceived: false,
      },
    },
  }]);
  renderHome();

  const row = await screen.findByRole("row", { name: /Open order #1024/ });
  expect(screen.getByRole("columnheader", { name: "Items" })).toBeInTheDocument();
  expect(within(row).getByText(/2 paperweights/i)).toBeInTheDocument();
  expect(within(row).getByText(/£200\.00/)).toBeInTheDocument();
  expect(within(row).getByText("Not received")).toBeInTheDocument();
});

test("links a contacted order to handover once its saved balance is clear", async () => {
  vi.mocked(getReadyContactedOrderIds).mockResolvedValueOnce(["order-1022"]);
  vi.mocked(getReadyPaymentBalances).mockResolvedValueOnce({ "order-1022": 0 });
  renderHome();

  expect(await screen.findByRole("link", { name: "Record handover for order #1022" }))
    .toHaveAttribute("href", "/order/order-1022#order-next");
});

test("opens an edit from the keyboard and returns focus to the row menu on Escape", async () => {
  // Radix observes control sizes in the open form. JSDOM has no layout engine.
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  try {
    renderHome();
    const trigger = await screen.findByRole("button", { name: "Edit options for order #1024" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });

    const item = await screen.findByRole("menuitem", { name: "Edit customer details" });
    fireEvent.keyDown(item, { key: "Enter" });
    const form = await screen.findByRole("dialog", { name: "Edit customer details" });
    await waitFor(() => expect(within(form).getByRole("heading", { name: "Edit customer details" })).toHaveFocus());

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(form).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  } finally {
    vi.unstubAllGlobals();
  }
});
