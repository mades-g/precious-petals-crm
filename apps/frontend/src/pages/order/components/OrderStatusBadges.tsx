import {
  CheckCircledIcon,
  CheckIcon,
  ClockIcon,
  CrossCircledIcon,
  ExitIcon,
  MinusCircledIcon,
  ReaderIcon,
  UpdateIcon,
} from "@radix-ui/react-icons";

import type { OrdersOrderStatusOptions, OrdersPaymentStatusOptions } from "@/services/pb/types";
import { formatSnakeCase } from "@/utils";

import styles from "./order-status-badges.module.css";

type BadgeStyle = {
  tone: "neutral" | "waiting" | "chosen" | "production" | "ready" | "complete" | "cancelled";
  icon: typeof ReaderIcon;
};

const stageStyles: Record<OrdersOrderStatusOptions, BadgeStyle> = {
  draft: { tone: "neutral", icon: ReaderIcon },
  to_choose: { tone: "waiting", icon: ClockIcon },
  chosen: { tone: "chosen", icon: CheckIcon },
  in_progress: { tone: "production", icon: UpdateIcon },
  ready: { tone: "ready", icon: CheckCircledIcon },
  left_the_studio: { tone: "complete", icon: ExitIcon },
  cancelled: { tone: "cancelled", icon: CrossCircledIcon },
};

const waitingPayment: BadgeStyle = { tone: "waiting", icon: ClockIcon };
const paidDeposit: BadgeStyle = { tone: "chosen", icon: CheckIcon };
const paymentStyles: Record<OrdersPaymentStatusOptions, BadgeStyle> = {
  waiting_first_deposit: waitingPayment,
  waiting_second_deposit: waitingPayment,
  waiting_final_balance: waitingPayment,
  first_deposit_paid: paidDeposit,
  second_deposit_paid: paidDeposit,
  final_balance_paid: { tone: "complete", icon: CheckCircledIcon },
};

const unrecorded: BadgeStyle = { tone: "neutral", icon: MinusCircledIcon };

const StatusBadge = ({ label, appearance }: { label: string; appearance: BadgeStyle }) => {
  const { tone, icon: Icon } = appearance;

  return (
    <span className={styles.badge} data-tone={tone}>
      <Icon aria-hidden="true" focusable="false" />
      <span>{label}</span>
    </span>
  );
};

export const OrderStageBadge = ({ status }: { status?: OrdersOrderStatusOptions }) => (
  <StatusBadge
    label={formatSnakeCase(status) || "No stage"}
    appearance={(status && stageStyles[status]) || unrecorded}
  />
);

export const PaymentStatusBadge = ({ status }: { status?: OrdersPaymentStatusOptions }) => (
  <StatusBadge
    label={formatSnakeCase(status) || "Not recorded"}
    appearance={(status && paymentStyles[status]) || unrecorded}
  />
);
