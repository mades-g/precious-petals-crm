import type { ReactNode } from "react";
import { ArrowLeftIcon, FileTextIcon } from "@radix-ui/react-icons";
import { Link } from "react-router";

import type { OrdersOrderStatusOptions, OrdersPaymentStatusOptions } from "@/services/pb/types";
import { formatCurrency, formatDate } from "@/utils";

import { OrderStageBadge, PaymentStatusBadge } from "./OrderStatusBadges";
import styles from "../order-detail.module.css";

type OrderHeaderProps = {
  orderLabel: string;
  backTo: string;
  invoiceHref: string;
  worklistSearch?: string;
  worklistQuery: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  status: OrdersOrderStatusOptions;
  paymentStatus: OrdersPaymentStatusOptions;
  occasionDate?: string;
  requiredBy?: string;
  outstanding?: number;
  actions: ReactNode;
};

export default function OrderHeader({
  orderLabel,
  backTo,
  invoiceHref,
  worklistSearch,
  worklistQuery,
  customerName,
  customerEmail,
  customerPhone,
  status,
  paymentStatus,
  occasionDate,
  requiredBy,
  outstanding,
  actions,
}: OrderHeaderProps) {
  return (
    <>
      <div className={styles.topBar}>
        <Link className={styles.backLink} to={backTo} state={{ worklistQuery }}>
          <ArrowLeftIcon aria-hidden="true" /> Orders
        </Link>
        <div className={styles.headerActions}>
          <Link
            className={`${styles.secondaryButton} ${styles.invoiceLink}`}
            to={invoiceHref}
            state={{ worklistSearch, worklistQuery }}
          >
            <FileTextIcon aria-hidden="true" /> Preview invoice
          </Link>
          {actions}
        </div>
      </div>
      <header className={styles.hero}>
        <div className={styles.heroIdentity}>
          <h1 id="order-heading">Order #{orderLabel}</h1>
          <p className={styles.customerName}>{customerName}</p>
          {(customerEmail || customerPhone) && (
            <p className={styles.contacts}>
              {customerEmail && <span>{customerEmail}</span>}
              {customerPhone && <span>{customerPhone}</span>}
            </p>
          )}
          <dl className={styles.statuses}>
            <div>
              <dt>Stage</dt>
              <dd><OrderStageBadge status={status} /></dd>
            </div>
            <div>
              <dt>Payment</dt>
              <dd><PaymentStatusBadge status={paymentStatus} /></dd>
            </div>
          </dl>
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>Occasion date</dt>
            <dd>{occasionDate ? formatDate(occasionDate) : "Not set"}</dd>
          </div>
          <div>
            <dt>Required by</dt>
            <dd>{requiredBy ? (requiredBy.includes("/") ? requiredBy : formatDate(requiredBy)) : "Not set"}</dd>
          </div>
          <div>
            <dt>Outstanding balance</dt>
            <dd>{outstanding == null ? "—" : formatCurrency(outstanding)}</dd>
          </div>
        </dl>
      </header>
    </>
  );
}
