import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PropsWithChildren } from "react";
import { expect, it, vi } from "vitest";

import { pb } from "@/services/pb/client";
import { useEmailActions, type UseEmailActionsInput } from "./useEmailActions";

vi.mock("@/services/pb/client", () => ({
  pb: { baseUrl: "http://localhost:8090", authStore: { token: "test-token" }, send: vi.fn() },
}));

it("sends invoice metadata and the saved order ID without draft prices", async () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const input: UseEmailActionsInput = {
    customer: null,
    order: { orderId: "order-1" } as UseEmailActionsInput["order"],
    currentOrderStatus: "chosen",
    frames: [],
    paperweight: null,
    extras: {
      replacementFlowers: true,
      replacementFlowersPrice: 40,
      collection: false,
      collectionPrice: null,
      delivery: false,
      deliveryPrice: null,
      recreateButtonhole: false,
      recreateButtonholePrice: null,
      returnUnusedFlowers: false,
      returnUnusedFlowersPrice: null,
      notes: "Uncommitted note",
    },
    totals: { subTotal: 100, vatRate: 0.2, vatTotal: 20, grandTotal: 120 },
  };

  const { result } = renderHook(() => useEmailActions(input), { wrapper });
  await act(() => result.current.sendEmail({
    key: "invoice",
    label: "Send invoice",
    description: "Send the saved invoice",
    endpoint: "invoice",
    emailType: "invoice",
    eventType: "invoice",
    templateKey: "email.invoice",
  }, "Invoice event note"));

  expect(pb.send).toHaveBeenCalledExactlyOnceWith("/api/email/invoice", {
    method: "POST",
    body: {
      orderId: "order-1",
      emailContext: {
        emailType: "invoice",
        eventType: "invoice",
        templateKey: "email.invoice",
        eventNote: "Invoice event note",
      },
    },
  });
  expect(result.current.emailStatus?.state).toBe("success");
});
