import { Pencil1Icon, PlusIcon } from "@radix-ui/react-icons";
import { useId, type ReactNode } from "react";
import { useFormContext } from "react-hook-form";

import { formatCurrency, formatDate } from "@/utils";

import type { CreateOrderFormValues } from "../create-new-customer-form/create-new-customer-form";
import ReviewDataRow from "../review-data-row/review-data-row";
import { getOrderReview } from "./review-data-summary";
import styles from "./review-data.module.css";

type ReviewDataProps = {
  onEditCustomer: () => void;
  onEditBouquets: () => void;
  onEditPaperweight: () => void;
};

const formatMoney = (pence: number) => formatCurrency(pence / 100);

const formatAddress = (
  ...parts: (string | null | undefined)[]
): string => parts.map((part) => part?.trim()).filter(Boolean).join(", ");

const formatSize = (width: number | null, height: number | null) =>
  width != null && height != null ? `${width} × ${height} in` : undefined;

type ReviewSectionProps = {
  title: string;
  action: string;
  onAction: () => void;
  adding?: boolean;
  children: ReactNode;
};

function ReviewSection({ title, action, onAction, adding, children }: ReviewSectionProps) {
  const headingId = useId();
  const Icon = adding ? PlusIcon : Pencil1Icon;

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <header className={styles.sectionHeader}>
        <h2 id={headingId}>{title}</h2>
        <button type="button" className={styles.editButton} onClick={onAction}>
          <Icon aria-hidden="true" />
          {action}
        </button>
      </header>
      <div className={styles.sectionContent}>{children}</div>
    </section>
  );
}

export default function ReviewData({
  onEditCustomer,
  onEditBouquets,
  onEditPaperweight,
}: ReviewDataProps) {
  const { getValues } = useFormContext<CreateOrderFormValues>();
  const values = getValues();
  const summary = getOrderReview(values);
  const billingAddress = formatAddress(
    values.billingAddressLine1,
    values.billingAddressLine2,
    values.billingTown,
    values.billingCounty,
    values.billingPostcode,
  );
  const deliveryAddress = formatAddress(
    values.deliveryAddressLine1,
    values.deliveryAddressLine2,
    values.deliveryTown,
    values.deliveryCounty,
    values.deliveryPostcode,
  );
  const showSameAsBillingAddress =
    values.deliverySameAsBilling || (billingAddress !== "" && deliveryAddress === billingAddress);
  const hasBouquetDraft = summary.bouquets.length > 0 || summary.incompleteBouquetCount > 0;
  const hasPaperweightDraft = Boolean(summary.paperweight) || summary.hasIncompletePaperweight;

  return (
    <div className={styles.review}>
      <ReviewSection title="Customer details" action="Edit customer details" onAction={onEditCustomer}>
        <dl className={styles.fields}>
          <ReviewDataRow label="Name">
            {[values.title, values.firstName, values.surname].filter(Boolean).join(" ")}
          </ReviewDataRow>
          <ReviewDataRow label="Occasion date">
            {values.occasionDate ? formatDate(values.occasionDate) : undefined}
          </ReviewDataRow>
          <ReviewDataRow label="Email">{values.email}</ReviewDataRow>
          <ReviewDataRow label="Telephone">{values.telephone}</ReviewDataRow>
          <ReviewDataRow label="Billing address">{billingAddress}</ReviewDataRow>
          <ReviewDataRow label="Delivery address">
            {showSameAsBillingAddress ? "Same as billing address" : deliveryAddress}
          </ReviewDataRow>
          <ReviewDataRow label="How recommended">{values.howRecommended}</ReviewDataRow>
        </dl>
      </ReviewSection>

      <ReviewSection
        title="Bouquets"
        action={hasBouquetDraft ? "Edit bouquets" : "Add bouquets"}
        onAction={onEditBouquets}
        adding={!hasBouquetDraft}
      >
        {!hasBouquetDraft && <p className={styles.empty}>No bouquets added.</p>}
        {summary.incompleteBouquetCount > 0 && (
          <p className={styles.incomplete}>
            {summary.incompleteBouquetCount === 1
              ? "One bouquet still needs required details."
              : `${summary.incompleteBouquetCount} bouquets still need required details.`}
          </p>
        )}
        {summary.bouquets.map(({ item, position, glassType, charges, totalPence }) => (
          <div className={styles.product} key={position}>
            <div className={styles.productHeading}>
              <h3>Bouquet {position}</h3>
              <strong>{formatMoney(totalPence)}</strong>
            </div>
            <dl className={styles.fields}>
              <ReviewDataRow label="Layout">{item.layout}</ReviewDataRow>
              <ReviewDataRow label="Frame type">{item.frameType}</ReviewDataRow>
              <ReviewDataRow label="Measured size">
                {formatSize(item.measuredWidthIn, item.measuredHeightIn)}
              </ReviewDataRow>
              <ReviewDataRow label="Recommended frame size">
                {formatSize(item.recommendedSizeWidthIn, item.recommendedSizeHeightIn)}
              </ReviewDataRow>
              <ReviewDataRow label="Preservation type">{item.preservationType}</ReviewDataRow>
              {item.preservationDate && (
                <ReviewDataRow label="Preservation date">{formatDate(item.preservationDate)}</ReviewDataRow>
              )}
              <ReviewDataRow label="Mount colour">{item.mountColour}</ReviewDataRow>
              <ReviewDataRow label="Glass">{glassType}</ReviewDataRow>
              {item.glassEngraving && (
                <ReviewDataRow label="Engraving text">{item.glassEngraving}</ReviewDataRow>
              )}
              {item.inclusions && (
                <ReviewDataRow label="Inclusions">
                  {item.inclusions === "Yes" && item.specialNotes.trim()
                    ? item.specialNotes.trim()
                    : item.inclusions}
                </ReviewDataRow>
              )}
            </dl>
            <dl className={styles.charges} aria-label={`Bouquet ${position} charges`}>
              {charges.map(({ label, pence }) => (
                <ReviewDataRow key={label} label={label}>{formatMoney(pence)}</ReviewDataRow>
              ))}
            </dl>
          </div>
        ))}
      </ReviewSection>

      <ReviewSection
        title="Paperweight"
        action={hasPaperweightDraft ? "Edit paperweight" : "Add paperweight"}
        onAction={onEditPaperweight}
        adding={!hasPaperweightDraft}
      >
        {summary.paperweight ? (
          <dl className={styles.fields}>
            <ReviewDataRow label="Quantity">{summary.paperweight.quantity}</ReviewDataRow>
            <ReviewDataRow label="Total price">{formatMoney(summary.paperweight.totalPence)}</ReviewDataRow>
          </dl>
        ) : summary.hasIncompletePaperweight ? (
          <p className={styles.incomplete}>Add a quantity and total price for the paperweight.</p>
        ) : (
          <p className={styles.empty}>No paperweights added.</p>
        )}
      </ReviewSection>

      <section className={`${styles.section} ${styles.total}`} aria-labelledby="order-review-total">
        <div className={styles.sectionContent}>
          <h2 id="order-review-total">Order total</h2>
          <dl className={styles.charges}>
            <ReviewDataRow label="Bouquets">{formatMoney(summary.bouquetsTotalPence)}</ReviewDataRow>
            <ReviewDataRow label="Paperweight">{formatMoney(summary.paperweight?.totalPence ?? 0)}</ReviewDataRow>
            <ReviewDataRow label="Total including VAT">{formatMoney(summary.totalPence)}</ReviewDataRow>
          </dl>
        </div>
      </section>
    </div>
  );
}
