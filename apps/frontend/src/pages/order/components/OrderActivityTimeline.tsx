import {
  ChatBubbleIcon,
  ChevronDownIcon,
  EnvelopeClosedIcon,
  FileTextIcon,
  TokensIcon,
  UpdateIcon,
} from "@radix-ui/react-icons";
import { useId, useMemo, useState } from "react";

import HeightTransition from "@/components/height-transition/height-transition";
import type { OrderPaymentsResponse } from "@/services/pb/types";

import { useOrderSmsLogs, useOrderStatusLogs } from "../hooks/useOrderActivity";
import type { EmailLogEntry } from "../types";
import { buildOrderActivity, type OrderActivityItem } from "../utils/buildOrderActivity";
import styles from "./order-activity-timeline.module.css";

type OrderActivityTimelineProps = {
  orderId: string;
  createdAt?: string | null;
  payments?: readonly OrderPaymentsResponse[];
  paymentsLoading?: boolean;
  paymentsError?: boolean;
  onRetryPayments?: () => unknown;
  emailLogs?: readonly EmailLogEntry[];
  emailLoading?: boolean;
  emailError?: boolean;
  onRetryEmails?: () => unknown;
};

const ORDER_ACTIVITY_PREVIEW_SIZE = 8;
const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const icons = {
  payment: TokensIcon,
  email: EnvelopeClosedIcon,
  sms: ChatBubbleIcon,
  status: UpdateIcon,
  created: FileTextIcon,
};

const ActivityEntry = ({ item }: { item: OrderActivityItem }) => {
  const Icon = icons[item.kind];
  const isoDate = item.date?.toISOString();
  return (
    <li className={styles.entry}>
      <span aria-hidden="true" className={styles.icon} data-kind={item.kind}>
        <Icon />
      </span>
      <div className={styles.entryContent}>
        <div className={styles.entryHeading}>
          <p className={styles.entryTitle}>{item.title}</p>
          {item.result && (
            <span className={styles.result} data-result={item.result}>
              {item.result}
            </span>
          )}
        </div>
        {item.description && <p className={styles.description}>{item.description}</p>}
        {item.date ? (
          <time className={styles.date} dateTime={item.dateOnly ? isoDate?.slice(0, 10) : isoDate}>
            <span>{dateFormatter.format(item.date)}</span>
            {!item.dateOnly && <span className={styles.clock}> {timeFormatter.format(item.date)}</span>}
          </time>
        ) : (
          <span className={styles.date}>Date unavailable</span>
        )}
        {Boolean(item.details?.length) && (
          <details className={styles.details}>
            <summary aria-label={`Details for ${item.title}`}>Details</summary>
            {item.details?.map((detail, index) => <p key={index}>{detail}</p>)}
          </details>
        )}
      </div>
    </li>
  );
};

const OrderActivityTimeline = ({
  orderId,
  createdAt,
  payments,
  paymentsLoading,
  paymentsError,
  onRetryPayments,
  emailLogs,
  emailLoading,
  emailError,
  onRetryEmails,
}: OrderActivityTimelineProps) => {
  const timelineId = useId();
  const sms = useOrderSmsLogs(orderId);
  const status = useOrderStatusLogs(orderId);
  const activity = useMemo(
    () => buildOrderActivity({
      createdAt,
      payments,
      emailLogs,
      smsLogs: sms.data,
      statusLogs: status.data,
    }),
    [createdAt, payments, emailLogs, sms.data, status.data],
  );
  const [expandedOrderId, setExpandedOrderId] = useState<string>();
  const showAll = expandedOrderId === orderId;
  const entries = showAll ? activity : activity.slice(0, ORDER_ACTIVITY_PREVIEW_SIZE);
  const loading = paymentsLoading || emailLoading || sms.isLoading || status.isLoading;
  const errors = [
    { hasError: paymentsError, label: "payments", retry: onRetryPayments },
    { hasError: emailError, label: "emails", retry: onRetryEmails },
    { hasError: sms.isError, label: "texts", retry: sms.refetch },
    { hasError: status.isError, label: "status changes", retry: status.refetch },
  ].filter(({ hasError }) => hasError);

  return (
    <section id="order-activity" tabIndex={-1} className={styles.panel} aria-labelledby="order-activity-heading">
      <header className={styles.header}>
        <h2 id="order-activity-heading">Activity</h2>
        {activity.length > ORDER_ACTIVITY_PREVIEW_SIZE && (
          <button
            className={styles.textButton}
            type="button"
            aria-controls={timelineId}
            aria-expanded={showAll}
            onClick={() => setExpandedOrderId(showAll ? undefined : orderId)}
          >
            {showAll ? "Show fewer events" : `Show all ${activity.length} events`}
            <ChevronDownIcon aria-hidden="true" />
          </button>
        )}
      </header>
      {loading && <p className={styles.notice} role="status">Loading activity…</p>}
      {errors.length > 0 && (
        <div className={styles.warning}>
          <p role="status">Couldn’t load {new Intl.ListFormat("en-GB").format(errors.map(({ label }) => label))}.</p>
          {errors.some(({ retry }) => retry) && (
            <button
              className={styles.textButton}
              type="button"
              onClick={() => errors.forEach(({ retry }) => { void retry?.(); })}
            >
              Retry activity
            </button>
          )}
        </div>
      )}
      {entries.length > 0 ? (
        <HeightTransition layoutKey={showAll ? 1 : 0} className={styles.timelineHeight} cancelOnFocus>
          <ol id={timelineId} className={styles.timeline} role="list" aria-label="Order activity, newest first">
            {entries.map((item) => <ActivityEntry key={item.id} item={item} />)}
          </ol>
        </HeightTransition>
      ) : !loading && errors.length === 0 && (
        <p className={styles.notice}>No activity recorded yet.</p>
      )}
    </section>
  );
};

export default OrderActivityTimeline;
