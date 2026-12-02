import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PropsWithChildren } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import { useOrderPaymentsMutations } from "./useOrderPayments";

const mocks = vi.hoisted(() => ({
  createPayment: vi.fn(),
  updatePayment: vi.fn(),
}));

vi.mock("@/api/order-payments", () => ({
  createOrderPayment: mocks.createPayment,
  updateOrderPayment: mocks.updatePayment,
  getOrderPayments: vi.fn(),
}));

const payment = {
  amount: 450,
  paymentType: "final_balance" as const,
  paidAt: "2026-10-19",
  notes: "Remaining balance paid in full",
  requiredBy: "01/12/2026",
  artistHours: 3.5,
};

const setup = () => {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useOrderPaymentsMutations("order-1"), { wrapper });
  return { ...hook, invalidate };
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.createPayment.mockResolvedValue({ id: "payment-1", ...payment });
  mocks.updatePayment.mockResolvedValue({ id: "payment-1", ...payment });
});

it("sends confirmation details with the payment and refreshes all payment and order views", async () => {
  const { result, invalidate } = setup();
  await act(async () => {
    await result.current.addPayment(payment);
  });

  expect(mocks.createPayment).toHaveBeenCalledExactlyOnceWith("order-1", payment);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["order-payments", "order-1"] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["customer", "order-1"] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["customers"] });
});

it("saves edited payments through the order-scoped command", async () => {
  const { result } = setup();
  await act(async () => {
    await result.current.updatePayment({ id: "payment-1", data: payment });
  });

  expect(mocks.updatePayment).toHaveBeenCalledExactlyOnceWith("order-1", "payment-1", payment);
});

it("returns server validation errors to the payment form", async () => {
  mocks.createPayment.mockRejectedValueOnce(new Error("Final balance must clear the saved remaining total."));
  const { result } = setup();
  await act(async () => {
    await expect(result.current.addPayment(payment)).rejects.toThrow(
      "Final balance must clear the saved remaining total.",
    );
  });
});
