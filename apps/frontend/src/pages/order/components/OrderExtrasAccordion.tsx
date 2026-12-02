import { useId, type FC } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Flex,
  Heading,
  Text,
  TextArea,
  TextField,
} from "@radix-ui/themes";

import type { FrameGlassDraft, OrderExtrasDraft } from "../types";
import styles from "./order-extras.module.css";

export type OrderExtrasAccordionProps = {
  orderExtras: OrderExtrasDraft;
  frameGlassDrafts: FrameGlassDraft[];
  summary: string[];
  onUpdateField: (
    key: keyof OrderExtrasDraft,
    value: OrderExtrasDraft[keyof OrderExtrasDraft],
  ) => void;
  onUpdateFrameGlass: (
    frameId: string,
    changes: Partial<Pick<FrameGlassDraft, "clearviewEnabled" | "price">>,
  ) => void;
  onSave: () => void;
  isSaving: boolean;
  isSaveDisabled: boolean;
  error?: string | null;
};

const parseNumberInput = (value: string) => {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  if (Number.isNaN(parsed)) return null;
  return parsed < 0 ? 0 : parsed;
};

const orderExtrasRows: Array<{
  id: string;
  label: string;
  toggleKey:
    | "replacementFlowers"
    | "collection"
    | "delivery"
    | "recreateButtonhole"
    | "returnUnusedFlowers";
  priceKey:
    | "replacementFlowersPrice"
    | "collectionPrice"
    | "deliveryPrice"
    | "recreateButtonholePrice"
    | "returnUnusedFlowersPrice";
}> = [
  {
    id: "replacement-flowers",
    label: "Replacement flowers",
    toggleKey: "replacementFlowers",
    priceKey: "replacementFlowersPrice",
  },
  {
    id: "collection",
    label: "Collection",
    toggleKey: "collection",
    priceKey: "collectionPrice",
  },
  {
    id: "delivery",
    label: "Delivery",
    toggleKey: "delivery",
    priceKey: "deliveryPrice",
  },
  {
    id: "recreate-buttonhole",
    label: "Recreate buttonhole",
    toggleKey: "recreateButtonhole",
    priceKey: "recreateButtonholePrice",
  },
  {
    id: "return-unused-flowers",
    label: "Return unused flowers",
    toggleKey: "returnUnusedFlowers",
    priceKey: "returnUnusedFlowersPrice",
  },
];

type ExtraFieldProps = {
  label: string;
  enabled: boolean;
  price: number | null | undefined;
  onToggle: (enabled: boolean) => void;
  onPriceChange: (price: number | null) => void;
  isSaving: boolean;
};

const ExtraField = ({ label, enabled, price, onToggle, onPriceChange, isSaving }: ExtraFieldProps) => {
  const id = useId();

  return (
    <li className={styles.row}>
      <div className={styles.option}>
        <Checkbox id={id} checked={enabled} onCheckedChange={(checked) => onToggle(Boolean(checked))} disabled={isSaving} />
        <label htmlFor={id}>{label}</label>
      </div>
      <div className={styles.price}>
        <label htmlFor={`${id}-price`}>Price (£)</label>
        <TextField.Root
          id={`${id}-price`}
          aria-label={`${label} price (£)`}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={price == null ? "" : String(price)}
          onChange={(event) => onPriceChange(parseNumberInput(event.target.value))}
          disabled={!enabled || isSaving}
        />
      </div>
    </li>
  );
};

const OrderExtrasAccordion: FC<OrderExtrasAccordionProps> = ({
  orderExtras,
  frameGlassDrafts,
  summary,
  onUpdateField,
  onUpdateFrameGlass,
  onSave,
  isSaving,
  isSaveDisabled,
  error,
}) => {
  const notesId = useId();

  return (
    <Card>
      <form
        aria-label="Order extras and notes"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!isSaving && !isSaveDisabled) onSave();
        }}
      >
        <Flex direction="column" gap="4">
          <Flex justify="between" align="start" wrap="wrap" gap="3">
            <Flex direction="column" gap="1">
              <Heading as="h2" size="3">Order extras</Heading>
              <Text size="1" color="gray">
                Update extras, glass upgrades, and order notes.
              </Text>
            </Flex>
            <Flex gap="2" wrap="wrap" justify="end">
              {summary.length > 0 ? (
                summary.map((item) => (
                  <Badge key={item} variant="soft" color="gray">
                    {item}
                  </Badge>
                ))
              ) : (
                <Text size="1" color="gray">
                  No extras added yet
                </Text>
              )}
            </Flex>
          </Flex>

          <Box>
            <Flex direction="column" gap="1" mb="2">
              <Text size="1" color="gray">
                Toggle each extra on only when needed, then set its price.
              </Text>
            </Flex>
            <ul className={styles.options} role="list">
              {orderExtrasRows.map((row) => (
                <ExtraField
                  key={row.id}
                  label={row.label}
                  enabled={Boolean(orderExtras[row.toggleKey])}
                  price={orderExtras[row.priceKey]}
                  isSaving={isSaving}
                  onToggle={(enabled) => {
                    onUpdateField(row.toggleKey, enabled);
                    if (!enabled) onUpdateField(row.priceKey, null);
                  }}
                  onPriceChange={(price) => onUpdateField(row.priceKey, price)}
                />
              ))}
            </ul>
          </Box>

          {frameGlassDrafts.length > 0 ? (
            <Box>
              <Flex direction="column" gap="1" mb="2">
                <Heading as="h3" size="3">Glass upgrades</Heading>
                <Text size="1" color="gray">
                  Conservation glass is the default. Enable Clearview UV glass
                  only where needed.
                </Text>
              </Flex>
              <ul className={styles.options} role="list">
                {frameGlassDrafts.map((draft) => (
                  <ExtraField
                    key={draft.frameId}
                    label={`Clearview UV glass for ${draft.label}`}
                    enabled={draft.clearviewEnabled}
                    price={draft.price}
                    isSaving={isSaving}
                    onToggle={(enabled) => onUpdateFrameGlass(draft.frameId, {
                      clearviewEnabled: enabled,
                      ...(enabled ? {} : { price: null }),
                    })}
                    onPriceChange={(price) => onUpdateFrameGlass(draft.frameId, { price })}
                  />
                ))}
              </ul>
            </Box>
          ) : null}

          {error ? (
            <Text as="p" role="alert" size="2" color="red">
              {error}
            </Text>
          ) : null}

          <Box>
            <Text as="label" htmlFor={notesId} size="2" weight="medium" mb="1">
              Notes
            </Text>
            <TextArea
              id={notesId}
              value={orderExtras.notes}
              onChange={(event) => onUpdateField("notes", event.target.value)}
              placeholder="Add notes for this order..."
              resize="vertical"
              disabled={isSaving}
            />
          </Box>

          <Flex justify="end">
            <Button size="2" type="submit" disabled={isSaving || isSaveDisabled}>
              {isSaving ? "Saving..." : "Save details"}
            </Button>
          </Flex>
        </Flex>
      </form>
    </Card>
  );
};

export default OrderExtrasAccordion;
