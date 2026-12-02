import type { SmsLogItem } from "@/api/get-sms-logs";
import type { OrderPaymentsResponse } from "@/services/pb/types";

import { buildOrderActivity } from "./buildOrderActivity";

const payment = {
  id: "payment-1",
  orderId: "order-1",
  amount: 50,
  paidAt: "2026-11-26 00:00:00.000Z",
  notes: "Online transfer",
  paymentType: "first_deposit",
  created: "2026-11-26 15:00:00.000Z",
  updated: "2026-11-26 15:00:00.000Z",
  collectionId: "payments",
  collectionName: "order_payments",
} as OrderPaymentsResponse;

const text: SmsLogItem = {
  id: "text-1",
  orderId: "order-1",
  type: "order_ready",
  toNumber: "07700 900123",
  sender: "Precious Petals",
  body: "Your order is ready.",
  status: "failed",
  error: "Provider unavailable",
  sentAt: "2026-11-28 18:00:00.000Z",
};

test("interleaves the persisted event sources by date, newest first", () => {
  const activity = buildOrderActivity({
    createdAt: "2026-11-24 11:30:00.000Z",
    payments: [payment],
    smsLogs: [text],
    emailLogs: [{
      id: "email-1",
      emailType: "invoice",
      status: "sent",
      sentAt: "2026-11-27 15:15:00.000Z",
      toEmail: "avery@example.test",
    }],
    statusLogs: [{
      id: "status-1",
      fromStatus: "in_progress",
      toStatus: "ready",
      changedAt: "2026-11-29 09:00:00.000Z",
      actorName: "Studio Reviewer",
    }],
  });

  expect(activity.map(({ kind, title }) => [kind, title])).toEqual([
    ["status", "Status changed"],
    ["sms", "Order ready text"],
    ["email", "Invoice email"],
    ["payment", "First deposit · £50.00"],
    ["created", "Order created"],
  ]);
  expect(activity[0].description).toBe("In progress → Ready · Studio Reviewer");
  expect(activity[1]).toMatchObject({
    result: "Failed",
    details: ["Your order is ready.", "Provider unavailable"],
  });
  expect(activity[2]).toMatchObject({ result: "Sent", description: "To avery@example.test" });
  expect(activity[3]).toMatchObject({ dateOnly: true, details: ["Online transfer"] });
});

test("uses available fallback dates and leaves unknown dates visible without inventing history", () => {
  const activity = buildOrderActivity({
    createdAt: "2026-11-24 11:30:00.000Z",
    payments: [{ ...payment, paidAt: "" }],
    smsLogs: [{ ...text, sentAt: "unknown" }],
    emailLogs: [{
      id: "email-1",
      eventType: "bouquet_recommendation_followup",
      status: "attempted",
      created: "2026-11-30 12:00:00.000Z",
      toEmail: "avery@example.test",
      meta: { recipientOverride: true, overrideRecipient: "test@example.test" },
    }],
  });

  expect(activity.map(({ kind }) => kind)).toEqual(["email", "payment", "created", "sms"]);
  expect(activity[0]).toMatchObject({
    title: "Recommendation follow-up email",
    result: "Attempted",
    description: "Test recipient test@example.test",
  });
  expect(activity[1]).toMatchObject({ date: new Date("2026-11-26T15:00:00Z"), dateOnly: false });
  expect(activity[3].date).toBeUndefined();
});
