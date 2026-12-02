import type { OrderDetails, OrderFrame } from "@/pages/order/types";
import { CLEARVIEW_GLASS_TYPE } from "@/services/pb/constants";
import { formatCurrency } from "@/utils";

import styles from "./order-item-summary.module.css";

type OrderItemSummaryProps = {
  frames: OrderDetails["frameOrder"];
  paperweight: OrderDetails["paperWeightOrder"];
};

function savedNumber(value: unknown) {
  // Older JSON extras can store numeric values as strings.
  const number = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : undefined;
}

function formatDimensions(widthValue: unknown, heightValue: unknown) {
  const width = savedNumber(widthValue);
  const height = savedNumber(heightValue);
  if (width == null || height == null || width <= 0 || height <= 0) return undefined;

  return `${width} × ${height} inches`;
}

function formatSavedSize(size?: string | null) {
  const parts = size?.replaceAll('"', "").replace(/\s*(?:inch(?:es)?|in)\s*$/i, "").split(/[x×]/i);
  return parts?.length === 2 ? formatDimensions(parts[0], parts[1]) : undefined;
}

function extraLabel(label: string, detail?: string, value?: number | null) {
  const price = savedNumber(value);
  const formattedPrice = price != null && price > 0 ? formatCurrency(price) : undefined;
  if (!detail && !formattedPrice) return undefined;

  return [label, detail && `– ${detail}`, formattedPrice && `(${formattedPrice})`]
    .filter(Boolean)
    .join(" ");
}

function FrameSummary({ frame }: { frame: OrderFrame }) {
  const { extras } = frame;
  const recommendedSize = formatSavedSize(frame.recommendedSize);
  const measuredSize = formatDimensions(extras?.measuredWidthIn, extras?.measuredHeightIn) ??
    formatSavedSize(frame.measuredSize);
  const sizeLabel = recommendedSize ?? (measuredSize ? `Measured ${measuredSize}` : undefined);
  const frameStyle = frame.frameType?.trim();
  const title = sizeLabel ?? (frameStyle || "Frame");
  const metadata = [sizeLabel && frameStyle, frame.layout?.trim(), frame.preservationType?.trim()]
    .filter(Boolean)
    .join(" · ");

  const savedPrice = savedNumber(frame.price);
  const price = savedPrice == null || savedPrice === 0
    ? savedNumber(extras?.framePrice) ?? savedPrice
    : savedPrice;
  const mountColour = frame.mountColour?.trim();
  const addons = [
    extraLabel("Additional mount", mountColour === "No Second Mount" ? undefined : mountColour, extras?.mountPrice),
    frame.inclusions === "Buttonhole" && "Buttonhole",
    frame.glassType?.trim().toLowerCase() === CLEARVIEW_GLASS_TYPE.toLowerCase() &&
      extraLabel("Clearview UV glass", undefined, extras?.glassPrice),
    extraLabel("Engraving", frame.glassEngraving?.trim(), extras?.glassEngravingPrice),
  ].filter(Boolean).join(" · ");

  return (
    <li className={styles.item}>
      <div className={styles.leading}>
        <strong>{title}</strong>
        {price != null && <span className={styles.price}>{formatCurrency(price)}</span>}
      </div>
      {metadata && <p className={styles.detail}>{metadata}</p>}
      {addons && <p className={styles.detail}>{addons}</p>}
    </li>
  );
}

export default function OrderItemSummary({ frames, paperweight }: OrderItemSummaryProps) {
  if (!frames.length && !paperweight) return <span className={styles.empty}>No items recorded</span>;

  const quantity = savedNumber(paperweight?.quantity);
  const paperweightCount = quantity != null && quantity > 0 ? quantity : 1;
  const paperweightTotal = formatCurrency(savedNumber(paperweight?.price));
  const received = paperweight?.paperweightReceived;

  return (
    <ul className={styles.items} role="list" aria-label="Order items">
      {frames.map((frame, index) => <FrameSummary key={frame.frameId || index} frame={frame} />)}
      {paperweight && (
        <li className={`${styles.item} ${styles.paperweight}`}>
          <div className={styles.leading}>
            <strong>{paperweightCount} {paperweightCount === 1 ? "paperweight" : "paperweights"}</strong>
            {paperweightTotal && <span className={styles.price}>Total {paperweightTotal}</span>}
          </div>
          <p className={styles.detail} data-received={received}>
            {received == null ? "Receipt not recorded" : received ? "Received" : "Not received"}
          </p>
        </li>
      )}
    </ul>
  );
}
