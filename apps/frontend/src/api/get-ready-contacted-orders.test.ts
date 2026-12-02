import { expect, it, vi } from "vitest";

import { getReadyContactedOrderIds } from "./get-ready-contacted-orders";

const mocks = vi.hoisted(() => ({
  sms: vi.fn(),
  email: vi.fn(),
}));

vi.mock("@/services/pb/client", () => ({
  pb: {
    collection: (name: string) => ({
      getFullList: name === "sms_logs" ? mocks.sms : mocks.email,
    }),
  },
}));

it("uses successful readiness messages, ignores email overrides, and combines both channels", async () => {
  mocks.sms.mockResolvedValue([{ orderId: "both" }, { orderId: "texted" }]);
  mocks.email.mockResolvedValue([
    { orderId: "both" },
    { orderId: "emailed" },
    { orderId: "test-send", meta: { recipientOverride: true } },
  ]);

  await expect(getReadyContactedOrderIds()).resolves.toEqual([
    "both",
    "texted",
    "emailed",
  ]);
  expect(mocks.sms).toHaveBeenCalledWith(
    expect.objectContaining({
      filter: expect.stringContaining('status = "sent"'),
    }),
  );
  expect(mocks.sms).toHaveBeenCalledWith(
    expect.objectContaining({
      filter: expect.stringContaining('type = "order_ready"'),
    }),
  );
  expect(mocks.email).toHaveBeenCalledWith(
    expect.objectContaining({
      filter: expect.stringContaining('emailType = "delivery_collect"'),
    }),
  );
});
