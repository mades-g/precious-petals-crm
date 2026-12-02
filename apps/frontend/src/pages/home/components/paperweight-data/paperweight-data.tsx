import { useEffect, useId, useRef } from "react";
import { Button, Checkbox, TextField } from "@radix-ui/themes";
import { useFormContext, useWatch } from "react-hook-form";

import HeightTransition from "@/components/height-transition/height-transition";

import type { ModalMode } from "../../home";
import styles from "../../product-fields.module.css";
import type { CreateOrderFormValues } from "../create-new-customer-form/create-new-customer-form";
import dialogStyles from "../create-new-order-modal/order-form-dialog.module.css";
import ProductField from "../product-field/product-field";

export default function PaperWeightData({ mode }: { mode: ModalMode }) {
  const receivedId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const {
    control,
    register,
    formState: { errors },
    setValue,
    setFocus,
    clearErrors,
  } = useFormContext<CreateOrderFormValues>();
  const hasPaperweight = useWatch({ control, name: "hasPaperweight" });
  const paperweightReceived = useWatch({ control, name: "paperweightReceived" });

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (hasPaperweight) setFocus("paperweightQuantity");
    else addButton.current?.focus();
  }, [hasPaperweight, setFocus]);

  const togglePaperweight = () => {
    const next = !hasPaperweight;
    moveFocus.current = true;
    setValue("hasPaperweight", next, { shouldValidate: true });

    if (!next) {
      setValue("paperweightQuantity", null, { shouldValidate: false });
      setValue("paperweightPrice", null, { shouldValidate: false });
      setValue("paperweightReceived", false, { shouldValidate: false });
      clearErrors(["paperweightQuantity", "paperweightPrice"]);
    }
  };

  return (
    <HeightTransition layoutKey={hasPaperweight ? 1 : 0} className={dialogStyles.heightTransition}>
      {hasPaperweight ? (
        <section className={`${styles.entry} ${styles.sections}`} aria-label="Paperweight details">
          <div className={styles.grid}>
            <ProductField label="Quantity" required error={errors.paperweightQuantity?.message}>
              {(attributes) => (
                <TextField.Root
                  {...attributes}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  {...register("paperweightQuantity", {
                    valueAsNumber: true,
                    required: "Quantity is required",
                    min: { value: 1, message: "At least 1" },
                  })}
                />
              )}
            </ProductField>
            <ProductField label="Total price (£)" required error={errors.paperweightPrice?.message}>
              {(attributes) => (
                <TextField.Root
                  {...attributes}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  {...register("paperweightPrice", {
                    valueAsNumber: true,
                    required: "Total price is required",
                  })}
                />
              )}
            </ProductField>
          </div>
          {mode === "edit" && (
            <div className={styles.received}>
              <Checkbox
                id={receivedId}
                checked={Boolean(paperweightReceived)}
                onCheckedChange={(checked) =>
                  setValue("paperweightReceived", checked === true, { shouldValidate: true })
                }
              />
              <label htmlFor={receivedId}>Paperweight received</label>
            </div>
          )}
          <div className={styles.header}>
            <Button
              type="button"
              variant="soft"
              color="red"
              className={styles.action}
              onClick={togglePaperweight}
            >
              Remove paperweight
            </Button>
          </div>
        </section>
      ) : (
        <div className={`${styles.empty} ${styles.header}`}>
          <p>No paperweight added.</p>
          <Button ref={addButton} type="button" variant="outline" className={styles.action} onClick={togglePaperweight}>
            Add paperweight
          </Button>
        </div>
      )}
    </HeightTransition>
  );
}
