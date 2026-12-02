import { useEffect, useId, useRef, useState } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Dialog } from "@radix-ui/themes";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseFormSetError } from "react-hook-form";

import { createNewOrder } from "@/api/create-new-order";
import HeightTransition from "@/components/height-transition/height-transition";

import CustomerData from "../customer-data/customer-data";
import BouquetData from "../bouquet-data/bouquet-data";
import PaperWeightData from "../paperweight-data/paperweight-data";
import CreateNewCustomerForm, {
  type CreateOrderFormValues,
} from "../create-new-customer-form/create-new-customer-form";
import ReviewData from "../review-data/review-data";
import { firstUnfinishedBouquetField, getOrderReview } from "../review-data/review-data-summary";
import ModalFooter from "../modal-footer/modal-footer";
import type { ModalMode } from "../../home";

import { editOrderStage } from "./services/edit-order.service";
import styles from "./order-form-dialog.module.css";

export type FormStage =
  | "customer_data"
  | "bouquet_data"
  | "paperweight_data"
  | "review_data";

const steps = [
  {
    id: "customer_data",
    label: "Customer",
    title: "Customer details",
    editTitle: "Edit customer details",
    guidance: "Add the contact, occasion and address details.",
    submitLabel: "Continue to bouquets",
  },
  {
    id: "bouquet_data",
    label: "Bouquets",
    title: "Bouquets",
    editTitle: "Edit bouquets",
    guidance: "Add the bouquets to frame, or continue for a paperweight-only order.",
    submitLabel: "Continue to paperweight",
  },
  {
    id: "paperweight_data",
    label: "Paperweight",
    title: "Paperweight",
    editTitle: "Edit paperweight",
    guidance: "Add a paperweight if one is part of the order.",
    submitLabel: "Review order",
  },
  {
    id: "review_data",
    label: "Review",
    title: "Review order",
    editTitle: "Review order",
    guidance: "Check the details and total before saving the order.",
    submitLabel: "Save order",
  },
] as const satisfies readonly {
  id: FormStage;
  label: string;
  title: string;
  editTitle: string;
  guidance: string;
  submitLabel: string;
}[];

type CreateNewOrderModalProps = {
  nextOrderNo?: number;
  isModalOpen: boolean;
  onCancel: () => void;
  modalMode: ModalMode;
  setCurrentFormStage: (stage: FormStage) => void;
  currentFormStage: FormStage;
  currentCustomerForm: Partial<CreateOrderFormValues> | null;
  selectedBouquetId?: string | null;
  returnFocusTo?: HTMLElement | null;
  onOpenFocus?: (dialog: HTMLElement) => void;
};

const unfinishedBouquetsMessage = "Complete or remove any unfinished bouquets before continuing.";

const reviewProblem = (values: CreateOrderFormValues) => {
  const review = getOrderReview(values);
  if (review.incompleteBouquetCount) return unfinishedBouquetsMessage;
  if (review.hasIncompletePaperweight) return "Enter a paperweight quantity and total price before continuing.";
  if (!review.bouquets.length && !review.paperweight) {
    return "Add at least one bouquet or paperweight to the order.";
  }
  return null;
};

export default function CreateNewOrderModal({
  isModalOpen,
  nextOrderNo,
  onCancel,
  currentFormStage,
  setCurrentFormStage,
  modalMode,
  currentCustomerForm,
  selectedBouquetId,
  returnFocusTo,
  onOpenFocus,
}: CreateNewOrderModalProps) {
  const formId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const previousStage = useRef<FormStage | null>(null);
  const saving = useRef(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const isCreate = modalMode === "create";
  const isCreateBouquetsStep = isCreate && currentFormStage === "bouquet_data";
  const stepIndex = steps.findIndex(({ id }) => id === currentFormStage);
  const step = steps[stepIndex];
  const isFinal = !isCreate || currentFormStage === "review_data";
  const nextStep = returnToReview ? "review_data" : steps[stepIndex + 1]?.id;
  const previousStep = isCreate && !returnToReview ? steps[stepIndex - 1]?.id : undefined;
  const editContext = [
    currentCustomerForm?.orderNo != null ? `Order #${currentCustomerForm.orderNo}` : "",
    [currentCustomerForm?.firstName, currentCustomerForm?.surname].filter(Boolean).join(" "),
  ].filter(Boolean).join(" · ");

  useEffect(() => {
    if (!isModalOpen) {
      previousStage.current = null;
      return;
    }

    if (dialog.current) dialog.current.scrollTop = 0;
    if (scrollArea.current) scrollArea.current.scrollTop = 0;
    if (previousStage.current && previousStage.current !== currentFormStage) {
      stepHeading.current?.focus({ preventScroll: true });
    }
    previousStage.current = currentFormStage;
  }, [isModalOpen, currentFormStage]);

  const dismiss = () => {
    onCancel();
    setCurrentFormStage("customer_data");
    setReturnToReview(false);
    setMessage(null);
  };

  const { mutateAsync: saveForm, isPending: isSaving } = useMutation({
    mutationFn: async (values: CreateOrderFormValues) => {
      if (isCreate) {
        await createNewOrder({ ...values, orderNo: nextOrderNo ? 0 : values.orderNo });
        return;
      }
      const result = await editOrderStage({
        stage: currentFormStage,
        values,
        currentCustomerForm,
      });
      if (!result.ok) throw new Error(result.error);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      const orderId = currentCustomerForm?.orderId;
      if (orderId) {
        void queryClient.invalidateQueries({ queryKey: ["customer", orderId] });
        void queryClient.invalidateQueries({ queryKey: ["order-payments", orderId] });
      }
      dismiss();
    },
    onError: (error: unknown) => {
      setMessage(error instanceof Error ? error.message : "Couldn’t save the order. Try again.");
    },
  });

  const goTo = (stage: FormStage, fromReview = false) => {
    setMessage(null);
    setReturnToReview(fromReview);
    setCurrentFormStage(stage);
  };

  const handleValidSubmit = async (
    values: CreateOrderFormValues,
    setFieldError: UseFormSetError<CreateOrderFormValues>,
  ) => {
    if (saving.current) return;
    setMessage(null);

    if (isCreateBouquetsStep) {
      for (const [index, bouquet] of values.bouquets.entries()) {
        const field = firstUnfinishedBouquetField(bouquet);
        if (field) {
          setFieldError(`bouquets.${index}.${field}`, { type: "required", message: "Required" }, { shouldFocus: true });
          setMessage(unfinishedBouquetsMessage);
          return;
        }
      }
    }

    if (isCreate && (isFinal || (nextStep === "review_data" && !returnToReview))) {
      const problem = reviewProblem(values);
      if (problem) {
        setMessage(problem);
        return;
      }
    }

    if (!isFinal && nextStep) {
      goTo(nextStep);
      return;
    }

    saving.current = true;
    try {
      await saveForm(values);
    } catch {
      // The mutation shows the failure alongside the save button.
    } finally {
      saving.current = false;
    }
  };

  return (
    <Dialog.Root
      open={isModalOpen}
      onOpenChange={(open) => {
        if (!open && !saving.current) dismiss();
      }}
    >
      <Dialog.Content
        ref={dialog}
        className={styles.dialog}
        maxWidth="780px"
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          if (saving.current) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          const active = document.activeElement;
          const candidate = returnFocusTo?.isConnected ? returnFocusTo : active;
          opener.current = candidate instanceof HTMLElement &&
            candidate !== document.body && !dialog.current?.contains(candidate) ? candidate : null;
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
          if (dialog.current) onOpenFocus?.(dialog.current);
        }}
        onCloseAutoFocus={(event) => {
          if (opener.current?.isConnected) {
            event.preventDefault();
            opener.current.focus({ preventScroll: true });
          }
        }}
      >
        {isModalOpen && (
          <>
            <header className={styles.header}>
              <div className={styles.titleRow}>
                <div>
                  <Dialog.Title className={styles.title} ref={titleRef} tabIndex={-1}>
                    {isCreate ? "New order" : step.editTitle}
                  </Dialog.Title>
                  <Dialog.Description className={styles.description}>
                    {isCreate ? "Create a studio order for a bouquet, a paperweight, or both." : editContext || "Update the details for this order."}
                  </Dialog.Description>
                </div>
                <Dialog.Close>
                  <button
                    className={styles.close}
                    type="button"
                    aria-label="Close order form"
                    disabled={isSaving}
                  >
                    <Cross2Icon aria-hidden="true" />
                  </button>
                </Dialog.Close>
              </div>
              {isCreate && (
                <ol className={styles.steps} role="list" aria-label="Order progress">
                  {steps.map(({ id, label }, index) => (
                    <li key={id} aria-current={index === stepIndex ? "step" : undefined}>
                      <span className={styles.stepNumber}>{index + 1}</span>
                      <span>{label}</span>
                    </li>
                  ))}
                </ol>
              )}
            </header>
            <div className={styles.body} ref={scrollArea} data-order-form-scroll>
              <CreateNewCustomerForm
                formId={formId}
                onValidSubmit={handleValidSubmit}
                onInvalidSubmit={() => setMessage(isCreateBouquetsStep
                  ? unfinishedBouquetsMessage
                  : "Check the fields with errors before continuing.")}
                defaultValues={isCreate ? { orderNo: nextOrderNo } : currentCustomerForm ?? undefined}
              >
                <HeightTransition layoutKey={currentFormStage} className={styles.heightTransition}>
                  <div key={currentFormStage} className={isCreate ? styles.stage : undefined}>
                    {isCreate && (
                      <div className={styles.stageIntro}>
                        <h2 ref={stepHeading} tabIndex={-1}>{step.title}</h2>
                        <p>{step.guidance}</p>
                      </div>
                    )}
                    {currentFormStage === "customer_data" && (
                      <CustomerData nextOrderNo={isCreate ? nextOrderNo : undefined} />
                    )}
                    {currentFormStage === "bouquet_data" && (
                      <BouquetData mode={modalMode} selectedBouquetId={selectedBouquetId} />
                    )}
                    {currentFormStage === "paperweight_data" && (
                      <PaperWeightData mode={modalMode} />
                    )}
                    {isCreate && currentFormStage === "review_data" && (
                      <ReviewData
                        onEditCustomer={() => goTo("customer_data", true)}
                        onEditBouquets={() => goTo("bouquet_data", true)}
                        onEditPaperweight={() => goTo("paperweight_data", true)}
                      />
                    )}
                  </div>
                </HeightTransition>
              </CreateNewCustomerForm>
            </div>
            <ModalFooter
              formId={formId}
              submitLabel={isCreate ? (returnToReview ? "Return to review" : step.submitLabel) : "Save changes"}
              onCancel={dismiss}
              onBack={previousStep ? () => goTo(previousStep) : undefined}
              isSaving={isSaving}
              isFinal={isFinal}
              message={message}
            />
          </>
        )}
      </Dialog.Content>
    </Dialog.Root>
  );
}
