import { ImageIcon, CubeIcon } from "@radix-ui/react-icons";

import { formatCurrency, formatDate } from "@/utils";

import type { LineItem, OrderPaperweight } from "../types";
import styles from "../order-detail.module.css";

type OrderItemsProps = {
  lineItems: LineItem[];
  paperweight: OrderPaperweight;
  onEditFrame: (frameId: string | null | undefined, trigger: HTMLButtonElement) => void;
  onEditPaperweight: (trigger: HTMLButtonElement) => void;
  isSavingPaperweight: boolean;
};

export default function OrderItems({
  lineItems,
  paperweight,
  onEditFrame,
  onEditPaperweight,
  isSavingPaperweight,
}: OrderItemsProps) {
  const products = lineItems.filter((item) => item.kind !== "extra");
  const extrasByFrame = new Map<string, LineItem[]>();
  for (const item of lineItems) {
    const frameId = item.frame?.frameId;
    if (item.kind === "extra" && frameId) {
      const extras = extrasByFrame.get(frameId) ?? [];
      extras.push(item);
      extrasByFrame.set(frameId, extras);
    }
  }

  if (!products.length) return <p className={styles.emptyItems}>No items found on this order.</p>;

  return (
    <ul className={styles.itemList} role="list" aria-label="Order items">
      {products.map((item) => {
        const isFrame = item.kind === "frame";
        const frameId = item.frame?.frameId;
        const extras = frameId ? extrasByFrame.get(frameId) : undefined;
        const presDate = item.frame?.preservationDate;
        const metadata = [
          item.frame?.layout,
          presDate ? `Preserved ${formatDate(presDate)}` : "",
          item.qty !== 1 ? `${item.qty} × ${formatCurrency(item.unitPrice)}` : "",
        ].filter(Boolean).join(" · ");
        const Icon = isFrame ? ImageIcon : CubeIcon;
        const actionLabel = isFrame ? "Edit frame" : "Edit paperweight";
        const editDisabled = isFrame ? !frameId : !paperweight?.paperWeightId || isSavingPaperweight;

        return (
          <li key={item.id} className={styles.item}>
            <div className={styles.itemMark}><Icon aria-hidden="true" /></div>
            <div className={styles.itemBody}>
              <p className={styles.itemDescription}>{item.description}</p>
              {metadata && <p className={styles.itemMeta}>{metadata}</p>}
              {extras?.length ? (
                <ul className={styles.itemExtras} role="list" aria-label="Frame extras">
                  {extras.map((extra) => (
                    <li key={extra.id}>
                      <span>{extra.description}</span>
                      <span>{formatCurrency(extra.total)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className={styles.itemActions}>
              <strong>{formatCurrency(item.total)}</strong>
              <button
                type="button"
                className={styles.itemEdit}
                onClick={({ currentTarget }) =>
                  isFrame ? onEditFrame(frameId, currentTarget) : onEditPaperweight(currentTarget)
                }
                disabled={editDisabled}
              >
                {actionLabel}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
