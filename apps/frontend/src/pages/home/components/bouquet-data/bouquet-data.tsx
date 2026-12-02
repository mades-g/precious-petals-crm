import { useEffect, useId, useRef } from "react";
import { Button, Popover, Select, TextArea, TextField } from "@radix-ui/themes";
import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { DayPicker } from "react-day-picker";
import { enGB } from "react-day-picker/locale";

import HeightTransition from "@/components/height-transition/height-transition";
import {
  CLEARVIEW_GLASS_TYPE,
  DEFAULT_FRAME_GLASS_TYPE,
  FRAME_INCLUSIONS_OPTIONS,
  FRAME_LAYOUT_OPTIONS,
  FRAME_MOUNT_COLOUR_OPTIONS,
  FRAME_PRESERVATION_TYPE_OPTIONS,
  FRAME_TYPE_OPTIONS,
} from "@/services/pb/constants";
import { formatDate, parseDateOnly, toDateOnlyValue } from "@/utils";

import type { ModalMode } from "../../home";
import styles from "../../product-fields.module.css";
import type {
  BouquetItemFormValues,
  CreateOrderFormValues,
} from "../create-new-customer-form/create-new-customer-form";
import dialogStyles from "../create-new-order-modal/order-form-dialog.module.css";
import ProductField from "../product-field/product-field";

import "react-day-picker/dist/style.css";

const MAX_BOUQUETS = 10;

const newBouquet: BouquetItemFormValues = {
  measuredWidthIn: null,
  measuredHeightIn: null,
  layout: "",
  recommendedSizeWidthIn: null,
  recommendedSizeHeightIn: null,
  preservationType: "",
  preservationDate: "",
  frameType: "",
  framePrice: null,
  mountColour: "",
  mountPrice: null,
  glassEngraving: "",
  glassEngravingPrice: null,
  glassType: DEFAULT_FRAME_GLASS_TYPE,
  glassPrice: null,
  inclusions: "",
  specialNotes: "",
};

type BouquetFieldPrefix = `bouquets.${number}`;
type BouquetNumberName =
  | "measuredWidthIn"
  | "measuredHeightIn"
  | "recommendedSizeWidthIn"
  | "recommendedSizeHeightIn"
  | "framePrice"
  | "mountPrice"
  | "glassEngravingPrice";

function BouquetNumber({
  prefix,
  name,
  label,
  error,
  required = false,
  disabled = false,
  step,
}: {
  prefix: BouquetFieldPrefix;
  name: BouquetNumberName;
  label: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  step: "any" | "0.01";
}) {
  const { register } = useFormContext<CreateOrderFormValues>();

  return (
    <ProductField label={label} required={required} error={error}>
      {(attributes) => (
        <TextField.Root
          {...attributes}
          type="number"
          inputMode="decimal"
          min="0"
          step={step}
          disabled={disabled}
          {...register(`${prefix}.${name}`, {
            valueAsNumber: true,
            required: required && "Required",
          })}
        />
      )}
    </ProductField>
  );
}

function BouquetSelect({
  prefix,
  name,
  label,
  options,
  placeholder,
  requiredMessage,
  error,
}: {
  prefix: BouquetFieldPrefix;
  name: "layout" | "preservationType" | "frameType" | "mountColour" | "inclusions";
  label: string;
  options: readonly string[];
  placeholder: string;
  requiredMessage?: string;
  error?: string;
}) {
  const { control } = useFormContext<CreateOrderFormValues>();

  return (
    <ProductField label={label} required={Boolean(requiredMessage)} error={error}>
      {(attributes) => (
        <Controller
          control={control}
          name={`${prefix}.${name}`}
          rules={{ required: requiredMessage }}
          render={({ field }) => (
            <Select.Root value={field.value || ""} onValueChange={field.onChange}>
              <Select.Trigger
                {...attributes}
                onBlur={field.onBlur}
                placeholder={placeholder}
                ref={field.ref}
              />
              <Select.Content>
                {options.map((option) => (
                  <Select.Item value={option} key={option}>{option}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          )}
        />
      )}
    </ProductField>
  );
}

type BouquetDataProps = {
  mode: ModalMode;
  selectedBouquetId?: string | null;
};

export default function BouquetData({ mode, selectedBouquetId }: BouquetDataProps) {
  const groupId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const focusAfterRemove = useRef<number | null>(null);
  const {
    control,
    register,
    setValue,
    setFocus,
    formState: { errors },
  } = useFormContext<CreateOrderFormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: "bouquets" });
  const bouquetValues = useWatch({ control, name: "bouquets" });

  useEffect(() => {
    if (focusAfterRemove.current === null) return;
    const index = Math.min(focusAfterRemove.current, fields.length - 1);
    focusAfterRemove.current = null;
    if (index < 0) addButton.current?.focus();
    else setFocus(`bouquets.${index}.measuredWidthIn`);
  }, [fields.length, setFocus]);

  useEffect(() => {
    bouquetValues?.forEach((bouquet, index) => {
      if (!bouquet?.glassType) {
        setValue(`bouquets.${index}.glassType`, DEFAULT_FRAME_GLASS_TYPE, {
          shouldDirty: false,
          shouldValidate: false,
        });
      }
      if (bouquet?.mountColour === "No Second Mount" && bouquet.mountPrice !== null) {
        setValue(`bouquets.${index}.mountPrice`, null, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (
        (bouquet?.glassType || DEFAULT_FRAME_GLASS_TYPE) !== CLEARVIEW_GLASS_TYPE &&
        bouquet?.glassPrice !== null
      ) {
        setValue(`bouquets.${index}.glassPrice`, null, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (bouquet?.inclusions !== "Yes" && bouquet?.specialNotes) {
        setValue(`bouquets.${index}.specialNotes`, "", {
          shouldDirty: true,
          shouldValidate: false,
        });
      }
    });
  }, [bouquetValues, setValue]);

  const selectedIndex = selectedBouquetId
    ? bouquetValues?.findIndex((bouquet) => bouquet?.id === selectedBouquetId) ?? -1
    : -1;
  const visibleIndexes = selectedIndex >= 0 ? [selectedIndex] : fields.map((_, index) => index);
  const addBouquet = (
    <Button
      ref={addButton}
      type="button"
      variant="outline"
      className={styles.action}
      disabled={fields.length >= MAX_BOUQUETS}
      onClick={() => append(newBouquet)}
    >
      {fields.length ? "Add another bouquet" : "Add bouquet"}
    </Button>
  );

  return (
    <HeightTransition layoutKey={fields.length} className={dialogStyles.heightTransition} contentClassName={styles.stage}>
      {fields.length === 0 && (
        <div className={`${styles.empty} ${styles.header}`}>
          <p>No bouquets added.</p>
          {!selectedBouquetId && addBouquet}
        </div>
      )}
      {visibleIndexes.map((index) => {
        const prefix = `bouquets.${index}` as const;
        const headingId = `${groupId}-${index}`;
        const bouquet = bouquetValues?.[index];
        const validation = errors.bouquets?.[index];
        const hasSecondMount = bouquet?.mountColour !== "No Second Mount";
        const hasEngraving = Boolean(bouquet?.glassEngraving?.trim());

        return (
          <section
            key={fields[index].id}
            className={`${styles.entry} ${styles.sections}`}
            aria-labelledby={headingId}
          >
            <header className={styles.header}>
              <h3 id={headingId}>Bouquet {index + 1}</h3>
              {!selectedBouquetId && (
                <Button
                  type="button"
                  size="2"
                  variant="soft"
                  color="red"
                  className={styles.action}
                  aria-label={`Remove bouquet ${index + 1}`}
                  onClick={() => {
                    focusAfterRemove.current = index;
                    remove(index);
                  }}
                >
                  Remove
                </Button>
              )}
            </header>

            <div className={styles.group}>
              <h4>Measurements</h4>
              <div className={styles.grid}>
                <fieldset className={styles.dimensionGroup}>
                  <legend>Measured size (in)</legend>
                  <div className={styles.dimensions}>
                    <BouquetNumber
                      prefix={prefix}
                      name="measuredWidthIn"
                      label="Width"
                      required
                      step="any"
                      error={validation?.measuredWidthIn?.message}
                    />
                    <BouquetNumber
                      prefix={prefix}
                      name="measuredHeightIn"
                      label="Height"
                      required
                      step="any"
                      error={validation?.measuredHeightIn?.message}
                    />
                  </div>
                </fieldset>
                <fieldset className={styles.dimensionGroup}>
                  <legend>Recommended frame size (in)</legend>
                  <div className={styles.dimensions}>
                    <BouquetNumber
                      prefix={prefix}
                      name="recommendedSizeWidthIn"
                      label="Width"
                      required
                      step="any"
                      error={validation?.recommendedSizeWidthIn?.message}
                    />
                    <BouquetNumber
                      prefix={prefix}
                      name="recommendedSizeHeightIn"
                      label="Height"
                      required
                      step="any"
                      error={validation?.recommendedSizeHeightIn?.message}
                    />
                  </div>
                </fieldset>
              </div>
            </div>

            <div className={styles.group}>
              <h4>Layout and preservation</h4>
              <div className={styles.grid}>
                <BouquetSelect
                  prefix={prefix}
                  name="layout"
                  label="Layout"
                  options={FRAME_LAYOUT_OPTIONS}
                  placeholder="Choose a layout"
                  requiredMessage="Layout is required"
                  error={validation?.layout?.message}
                />
                <BouquetSelect
                  prefix={prefix}
                  name="preservationType"
                  label="Preservation type"
                  options={FRAME_PRESERVATION_TYPE_OPTIONS}
                  placeholder="Choose a preservation type"
                  requiredMessage="Preservation type is required"
                  error={validation?.preservationType?.message}
                />
                <ProductField
                  label="Preservation date"
                  error={validation?.preservationDate?.message}
                >
                  {(attributes) => (
                    <Controller
                      name={`${prefix}.preservationDate`}
                      control={control}
                      render={({ field }) => (
                        <Popover.Root>
                          <Popover.Trigger>
                            <Button {...attributes} type="button" variant="outline" ref={field.ref}>
                              {field.value ? formatDate(field.value) : "Choose a date (optional)"}
                            </Button>
                          </Popover.Trigger>
                          <Popover.Content align="start" className={styles.calendar}>
                            <DayPicker
                              locale={enGB}
                              mode="single"
                              selected={field.value ? parseDateOnly(field.value) : undefined}
                              onSelect={(date) => field.onChange(date ? toDateOnlyValue(date) : undefined)}
                            />
                          </Popover.Content>
                        </Popover.Root>
                      )}
                    />
                  )}
                </ProductField>
              </div>
            </div>

            <div className={styles.group}>
              <h4>Frame and mount</h4>
              <div className={styles.grid}>
                <BouquetSelect
                  prefix={prefix}
                  name="frameType"
                  label="Frame type"
                  options={FRAME_TYPE_OPTIONS}
                  placeholder="Choose a frame"
                  requiredMessage="Frame type is required"
                  error={validation?.frameType?.message}
                />
                <BouquetNumber
                  prefix={prefix}
                  name="framePrice"
                  label="Frame price (£)"
                  required
                  step="0.01"
                  error={validation?.framePrice?.message}
                />
                <BouquetSelect
                  prefix={prefix}
                  name="mountColour"
                  label="Mount colour"
                  options={FRAME_MOUNT_COLOUR_OPTIONS}
                  placeholder="Choose a mount colour"
                  requiredMessage="Mount colour is required"
                  error={validation?.mountColour?.message}
                />
                <BouquetNumber
                  prefix={prefix}
                  name="mountPrice"
                  label="Mount price (£)"
                  required={hasSecondMount}
                  disabled={!hasSecondMount}
                  step="0.01"
                  error={validation?.mountPrice?.message}
                />
              </div>
            </div>

            <div className={styles.group}>
              <h4>Finishing details</h4>
              <HeightTransition
                layoutKey={bouquet?.inclusions === "Yes" ? 1 : 0}
                className={dialogStyles.heightTransition}
                contentClassName={styles.grid}
              >
                <BouquetSelect
                  prefix={prefix}
                  name="inclusions"
                  label="Inclusions"
                  options={FRAME_INCLUSIONS_OPTIONS}
                  placeholder="Choose inclusions (optional)"
                />
                {bouquet?.inclusions === "Yes" && (
                  <ProductField label="Inclusion details">
                    {(attributes) => (
                      <TextArea {...attributes} rows={3} {...register(`${prefix}.specialNotes`)} />
                    )}
                  </ProductField>
                )}
                {mode === "edit" && (
                  <>
                    <ProductField label="Glass engraving">
                      {(attributes) => (
                        <TextField.Root {...attributes} {...register(`${prefix}.glassEngraving`)} />
                      )}
                    </ProductField>
                    <BouquetNumber
                      prefix={prefix}
                      name="glassEngravingPrice"
                      label="Engraving price (£)"
                      required={hasEngraving}
                      disabled={!hasEngraving}
                      step="0.01"
                      error={validation?.glassEngravingPrice?.message}
                    />
                  </>
                )}
              </HeightTransition>
            </div>
          </section>
        );
      })}
      {fields.length > 0 && !selectedBouquetId && (
        <div className={styles.header}>
          {addBouquet}
          {fields.length >= MAX_BOUQUETS && <p>{MAX_BOUQUETS} bouquet limit reached.</p>}
        </div>
      )}
    </HeightTransition>
  );
}
