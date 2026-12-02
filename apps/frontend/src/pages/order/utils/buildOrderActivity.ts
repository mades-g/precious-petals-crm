import type { SmsLogItem } from "@/api/get-sms-logs";
import type { OrderPaymentsResponse } from "@/services/pb/types";
import { formatCurrency, formatSnakeCase } from "@/utils";

import type { EmailLogEntry } from "../types";
import { isAutomatedRecommendationFollowUpLog } from "./deriveRecommendationReminderSummary";

type WithCreatedDate<Log> = Log & { created?: string };
type MessageResult = "Sent" | "Failed" | "Attempted" | "Logged";

export type OrderStatusLog = {
  id: string;
  fromStatus?: string;
  toStatus: string;
  changedAt: string;
  actorName?: string;
};

export type OrderActivityItem = {
  id: string;
  kind: "payment" | "email" | "sms" | "status" | "created";
  title: string;
  description?: string;
  result?: MessageResult;
  date?: Date;
  dateOnly?: boolean;
  details?: string[];
};

type OrderActivitySources = {
  createdAt?: string | null;
  payments?: readonly OrderPaymentsResponse[];
  emailLogs?: readonly WithCreatedDate<EmailLogEntry>[];
  smsLogs?: readonly WithCreatedDate<SmsLogItem>[];
  statusLogs?: readonly OrderStatusLog[];
};

const activityDate = (value?: string | null) => {
  if (!value?.trim()) return undefined;
  const date = new Date(value.trim().replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const messageResult = (status?: string): MessageResult => {
  switch (status?.trim().toLowerCase()) {
    case "sent": return "Sent";
    case "failed": return "Failed";
    case "attempted": return "Attempted";
    default: return "Logged";
  }
};

const emailActivityLabels = new Map([
  ["bouquet_recommendation", "Recommendation email"],
  ["recommendation_bouquet", "Recommendation email"],
  ["recommendation_paperweight", "Paperweight recommendation email"],
  ["invoice", "Invoice email"],
  ["receipt", "Receipt email"],
  ["delivery_collect", "Collection or delivery email"],
  ["status_update", "Status update email"],
  ["comment", "Comment email"],
]);

const smsActivityLabels = new Map([
  ["chase_to_choose", "Choice reminder text"],
  ["order_ready", "Order ready text"],
  ["invite_to_pay_final_balance", "Final balance reminder text"],
  ["custom", "Custom text"],
  ["deposit_reminder", "Deposit reminder text"],
  ["paperweight_received", "Paperweight received text"],
  ["framing_complete", "Framing complete text"],
]);

const cleanDetails = (...values: (string | null | undefined)[]) =>
  values.map((value) => value?.trim() ?? "").filter(Boolean);

const emailRecipient = (log: EmailLogEntry) => {
  if (log.meta?.recipientOverride === true) {
    const override = log.meta.overrideRecipient;
    return typeof override === "string" && override.trim()
      ? `Test recipient ${override.trim()}`
      : "Test recipient override";
  }

  const recipient = log.toEmail?.trim() || log.toName?.trim();
  return recipient ? `To ${recipient}` : undefined;
};

export const buildOrderActivity = ({
  createdAt,
  payments = [],
  emailLogs = [],
  smsLogs = [],
  statusLogs = [],
}: OrderActivitySources): OrderActivityItem[] => {
  const activity: OrderActivityItem[] = [];
  const createdDate = activityDate(createdAt);
  if (createdDate) {
    activity.push({
      id: "order-created",
      kind: "created",
      title: "Order created",
      date: createdDate,
    });
  }

  for (const payment of payments) {
    const paidAt = activityDate(payment.paidAt);
    const label = payment.paymentType === "other"
      ? "Other payment"
      : formatSnakeCase(payment.paymentType) || "Payment";
    activity.push({
      id: `payment-${payment.id}`,
      kind: "payment",
      title: [label, formatCurrency(payment.amount)].filter(Boolean).join(" · "),
      date: paidAt ?? activityDate(payment.created),
      dateOnly: Boolean(paidAt),
      details: cleanDetails(payment.notes),
    });
  }

  for (const log of emailLogs) {
    const title = isAutomatedRecommendationFollowUpLog(log)
      ? "Recommendation follow-up email"
      : emailActivityLabels.get(log.eventType?.trim() ?? "") ??
        emailActivityLabels.get(log.emailType?.trim() ?? "") ??
        "Email";
    activity.push({
      id: `email-${log.id}`,
      kind: "email",
      title,
      description: emailRecipient(log),
      result: messageResult(log.status),
      date: activityDate(log.sentAt) ?? activityDate(log.created),
      details: cleanDetails(log.subject, log.eventNote, log.error),
    });
  }

  for (const log of smsLogs) {
    const title = smsActivityLabels.get(log.type?.trim() ?? "") ?? "Text message";
    activity.push({
      id: `sms-${log.id}`,
      kind: "sms",
      title,
      description: log.toNumber?.trim() ? `To ${log.toNumber.trim()}` : undefined,
      result: messageResult(log.status),
      date: activityDate(log.sentAt) ?? activityDate(log.created),
      details: cleanDetails(log.body, log.error),
    });
  }

  for (const log of statusLogs) {
    const from = formatSnakeCase(log.fromStatus?.trim());
    const to = formatSnakeCase(log.toStatus?.trim());
    const transition = from && to ? `${from} → ${to}` : to;
    activity.push({
      id: `status-${log.id}`,
      kind: "status",
      title: "Status changed",
      description: [transition, log.actorName?.trim()].filter(Boolean).join(" · "),
      date: activityDate(log.changedAt),
    });
  }

  return activity.sort(
    (left, right) =>
      (right.date?.getTime() ?? -Infinity) - (left.date?.getTime() ?? -Infinity) ||
      left.id.localeCompare(right.id),
  );
};
