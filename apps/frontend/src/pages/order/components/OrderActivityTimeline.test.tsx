import { fireEvent, render, screen, within } from "@testing-library/react";

import OrderActivityTimeline from "./OrderActivityTimeline";

vi.mock("../hooks/useOrderActivity", () => ({
  useOrderSmsLogs: () => ({
    data: [{
      id: "sms-1",
      type: "order_ready",
      body: "Your order is ready for collection.",
      toNumber: "07700 900123",
      sentAt: "2026-11-27 16:10:00.000Z",
      status: "failed",
      error: "Provider unavailable",
    }],
  }),
  useOrderStatusLogs: () => ({
    data: [{
      id: "change-1",
      fromStatus: "in_progress",
      toStatus: "ready",
      changedAt: "2026-11-28 09:05:00.000Z",
    }],
  }),
}));

test("shows available saved activity and retries a failed source independently", () => {
  const retryEmails = vi.fn();
  render(
    <OrderActivityTimeline
      orderId="order-1"
      createdAt="2026-11-20 14:30:00.000Z"
      emailError
      onRetryEmails={retryEmails}
    />,
  );

  const timeline = screen.getByRole("region", { name: "Activity" });
  const entries = within(timeline).getAllByRole("listitem");
  expect(entries).toHaveLength(3);
  expect(entries[0]).toHaveTextContent("In progress → Ready");
  expect(entries[1]).toHaveTextContent("Order ready text");
  expect(entries[1]).toHaveTextContent("Failed");
  expect(entries[2]).toHaveTextContent("Order created");
  expect(within(timeline).getByRole("status")).toHaveTextContent("Couldn’t load emails.");

  fireEvent.click(within(timeline).getByRole("button", { name: "Retry activity" }));
  expect(retryEmails).toHaveBeenCalledTimes(1);
});

test("expands and collapses the older events while retaining focus on the activity control", () => {
  const emailLogs = Array.from({ length: 6 }, (_, index) => ({
    id: `email-${index}`,
    sentAt: "2026-11-25 09:00:00.000Z",
  }));
  render(
    <OrderActivityTimeline
      orderId="order-1"
      createdAt="2026-11-20 14:30:00.000Z"
      emailLogs={emailLogs}
    />,
  );

  const timeline = screen.getByRole("list", { name: "Order activity, newest first" });
  const content = timeline.parentElement!;
  const container = content.parentElement!;
  const measure = () => new DOMRect(0, 0, 320, within(timeline).getAllByRole("listitem").length * 60);
  vi.spyOn(content, "getBoundingClientRect").mockImplementation(measure);
  vi.spyOn(container, "getBoundingClientRect").mockImplementation(measure);
  const animate = vi.fn().mockReturnValue({ cancel: vi.fn(), playState: "running" });
  container.animate = animate;

  const toggle = screen.getByRole("button", { name: "Show all 9 events" });
  toggle.focus();
  expect(toggle).toHaveAttribute("aria-controls", timeline.id);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(within(timeline).getAllByRole("listitem")).toHaveLength(8);

  fireEvent.click(toggle);
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAccessibleName("Show fewer events");
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(within(timeline).getAllByRole("listitem")).toHaveLength(9);

  fireEvent.click(toggle);
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAccessibleName("Show all 9 events");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(within(timeline).getAllByRole("listitem")).toHaveLength(8);
  expect(animate.mock.calls.map(([frames]) => (frames as Keyframe[]).map(({ height }) => height))).toEqual([
    ["480px", "540px"],
    ["540px", "480px"],
  ]);
});
