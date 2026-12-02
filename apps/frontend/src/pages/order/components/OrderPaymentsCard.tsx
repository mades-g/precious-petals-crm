import { useEffect, useId, useMemo, useRef, useState, type FC } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import {
  Button,
  Card,
  Flex,
  Heading,
  IconButton,
  Popover,
  Select,
  Text,
  TextField,
} from "@radix-ui/themes";
import { DayPicker } from "react-day-picker";
import { enGB } from "react-day-picker/locale";

import type {
  OrderPaymentsPaymentTypeOptions,
  OrderPaymentsResponse,
} from "@/services/pb/types";
import {
  formatCurrency,
  formatDate,
  parseDateOnly,
  formatSnakeCase,
  todayDateOnly,
  toDateOnlyValue,
} from "@/utils";
import type { CreateOrderPaymentDraft } from "@/api/order-payments";
import HeightTransition from "@/components/height-transition/height-transition";

import "react-day-picker/dist/style.css";
import styles from "./order-payments-card.module.css";

const PAYMENT_TYPE_OPTIONS: OrderPaymentsPaymentTypeOptions[] = [
  "first_deposit",
  "second_deposit",
  "final_balance",
  "other",
];
const PAYMENT_HISTORY_ORDER: OrderPaymentsPaymentTypeOptions[] = [
  "first_deposit",
  "second_deposit",
  "other",
  "final_balance",
];

const PAPERWEIGHT_ONLY_ARTIST_HOURS = "0.1";

const defaultPaidAt = () => todayDateOnly();

type PaymentDatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  disabled?: boolean;
  allowClear?: boolean;
};

const PaymentDatePicker: FC<PaymentDatePickerProps> = ({
  value,
  onChange,
  placeholder,
  label,
  disabled,
  allowClear,
}) => {
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const selected = value ? parseDateOnly(value.slice(0, 10)) : undefined;

  return (
    <div className={styles.dateField}>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger>
          <Button
            type="button"
            aria-label={label}
            aria-describedby={valueId}
            variant="outline"
            disabled={disabled}
          >
            <span id={valueId}>{value ? formatDate(value) : placeholder}</span>
          </Button>
        </Popover.Trigger>
        <Popover.Content align="start" collisionPadding={8} className={styles.calendar}>
          <DayPicker
            locale={enGB}
            mode="single"
            defaultMonth={selected}
            selected={selected}
            onSelect={(date) => {
              onChange(date ? toDateOnlyValue(date) : "");
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Root>
      {allowClear && value ? (
        <IconButton
          aria-label={`Clear ${label}`}
          variant="ghost"
          type="button"
          onClick={() => onChange("")}
          disabled={disabled}
        >
          <Cross2Icon height="16" width="16" />
        </IconButton>
      ) : null}
    </div>
  );
};

type OrderPaymentsCardProps = {
  payments: OrderPaymentsResponse[];
  isLoading: boolean;
  isError: boolean;
  isSaving: boolean;
  outstanding?: number;
  orderRequiredBy?: string | null;
  orderArtistHours?: number | null;
  isPaperweightOnly?: boolean;
  onCreate: (payload: CreateOrderPaymentDraft) => Promise<unknown>;
  onUpdate: (payload: {
    id: string;
    data: CreateOrderPaymentDraft;
  }) => Promise<unknown>;
  disabled?: boolean;
};

const OrderPaymentsCard: FC<OrderPaymentsCardProps> = ({
  payments,
  isLoading,
  isError,
  isSaving,
  outstanding,
  orderRequiredBy,
  orderArtistHours,
  isPaperweightOnly = false,
  onCreate,
  onUpdate,
  disabled,
}) => {
  const formId = useId();
  const historyHeadingId = useId();
  const editAmountInput = useRef<HTMLInputElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const [amount, setAmount] = useState("");
  const [paymentType, setPaymentType] =
    useState<OrderPaymentsPaymentTypeOptions | undefined>(undefined);
  const [paidAt, setPaidAt] = useState(defaultPaidAt());
  const [notes, setNotes] = useState("");
  const [requiredBy, setRequiredBy] = useState("");
  const [artistHours, setArtistHours] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const hasOutstanding =
    typeof outstanding === "number" && Number.isFinite(outstanding);
  const roundCurrency = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editPaymentType, setEditPaymentType] =
    useState<OrderPaymentsPaymentTypeOptions>("first_deposit");
  const [editPaidAt, setEditPaidAt] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editRequiredBy, setEditRequiredBy] = useState("");
  const [editArtistHours, setEditArtistHours] = useState("");

  useEffect(() => {
    if (editingId) editAmountInput.current?.focus();
  }, [editingId]);

  const hasPayments = payments.length > 0;
  const hasSecondDeposit = payments.some(
    (payment) => payment.paymentType === "second_deposit",
  );
  const inputsDisabled = Boolean(disabled) || isSaving || isLoading || isError;
  const outstandingLabel = useMemo(() => {
    if (typeof outstanding !== "number") return null;
    return formatCurrency(outstanding) ?? undefined;
  }, [outstanding]);

  const maxAllowedForNew = hasOutstanding
    ? roundCurrency(outstanding ?? 0)
    : null;

  const maxAllowedForEdit = (payment: OrderPaymentsResponse) => {
    if (!hasOutstanding) return null;
    return roundCurrency((outstanding ?? 0) + payment.amount);
  };

  const hasDuplicateType = (
    type: OrderPaymentsPaymentTypeOptions,
    excludeId?: string,
  ) => {
    if (type === "other") return false;
    return payments.some(
      (payment) => payment.paymentType === type && payment.id !== excludeId,
    );
  };

  const requiresNotes = (type: OrderPaymentsPaymentTypeOptions) =>
    type === "other";

  const requiresFirstDeposit = (type: OrderPaymentsPaymentTypeOptions) =>
    type === "second_deposit" || type === "final_balance";

  const requiresRequiredBy = (type: OrderPaymentsPaymentTypeOptions) =>
    type === "second_deposit" || type === "final_balance";
  const requiresArtistHours = (type: OrderPaymentsPaymentTypeOptions) =>
    type === "second_deposit" || type === "final_balance";

  const paymentShowsRequiredBy = paymentType !== undefined && requiresRequiredBy(paymentType);
  const paymentShowsArtistHours = paymentType !== undefined && requiresArtistHours(paymentType);
  const editPaymentFields = `edit-${requiresRequiredBy(editPaymentType)}-${requiresArtistHours(editPaymentType)}`;

  const getDefaultArtistHours = () =>
    orderArtistHours != null
      ? String(orderArtistHours)
      : isPaperweightOnly
        ? PAPERWEIGHT_ONLY_ARTIST_HOURS
        : "";

  const isFinalBalance = (type: OrderPaymentsPaymentTypeOptions) =>
    type === "final_balance";

  const allowsZeroAmount = (type: OrderPaymentsPaymentTypeOptions) =>
    type === "second_deposit" || type === "final_balance";

  const isZeroRemaining = (remaining: number) => Math.abs(remaining) < 0.01;

  const isPaymentTypeDisabled = (
    type: OrderPaymentsPaymentTypeOptions,
    options?: {
      excludeId?: string;
      currentType?: OrderPaymentsPaymentTypeOptions;
    },
  ) => {
    if (options?.currentType === type) return false;
    if (type !== "other" && hasDuplicateType(type, options?.excludeId)) {
      return true;
    }
    if (
      requiresFirstDeposit(type) &&
      !payments.some(
        (payment) =>
          payment.paymentType === "first_deposit" &&
          payment.id !== options?.excludeId,
      )
    ) {
      return true;
    }
    return false;
  };

  const toUkDate = (value: string) => {
    if (!value || !value.includes("-")) return value;
    const [year, month, day] = value.split("-");
    if (!year || !month || !day) return value;
    return `${day}/${month}/${year}`;
  };
  const toIsoDate = (value: string) => {
    const trimmed = value.trim();
    if (parseDateOnly(trimmed)) return trimmed;
    if (!trimmed || !trimmed.includes("/")) return "";
    const [day, month, year] = trimmed.split("/");
    if (!day || !month || !year) return "";
    const isoDate = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return parseDateOnly(isoDate) ? isoDate : "";
  };

  const handlePaymentTypeChange = (next: OrderPaymentsPaymentTypeOptions) => {
    setPaymentType(next);
    if (!requiresRequiredBy(next)) {
      setRequiredBy("");
      setArtistHours("");
      return;
    }
    if (requiredBy.trim() === "") {
      setRequiredBy(toIsoDate(orderRequiredBy ?? ""));
    }
    if (artistHours.trim() === "") {
      setArtistHours(getDefaultArtistHours());
    }
  };

  const handleEditPaymentTypeChange = (
    next: OrderPaymentsPaymentTypeOptions,
  ) => {
    setEditPaymentType(next);
    if (!requiresRequiredBy(next)) {
      setEditRequiredBy("");
      setEditArtistHours("");
      return;
    }
    if (editRequiredBy.trim() === "") {
      setEditRequiredBy(toIsoDate(orderRequiredBy ?? ""));
    }
    if (editArtistHours.trim() === "") {
      setEditArtistHours(getDefaultArtistHours());
    }
  };

  const handleSubmit = async () => {
    setSaveMessage("");
    if (!paymentType) {
      setSubmitError("Select a payment type.");
      return;
    }

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setSubmitError("Enter a valid amount.");
      return;
    }
    if (!allowsZeroAmount(paymentType) && parsedAmount === 0) {
      setSubmitError("Amount must be greater than 0 for this payment type.");
      return;
    }
    if (maxAllowedForNew != null && parsedAmount > maxAllowedForNew) {
      setSubmitError("Amount exceeds outstanding balance.");
      return;
    }
    if (hasDuplicateType(paymentType)) {
      setSubmitError("That payment type is already recorded.");
      return;
    }
    if (requiresFirstDeposit(paymentType) && isPaymentTypeDisabled(paymentType)) {
      setSubmitError(
        "Record first deposit before adding second deposit or final balance.",
      );
      return;
    }
    if (
      isFinalBalance(paymentType) &&
      maxAllowedForNew != null &&
      !isZeroRemaining(maxAllowedForNew - parsedAmount)
    ) {
      setSubmitError("Final balance must clear the remaining total.");
      return;
    }
    if (requiresNotes(paymentType) && notes.trim() === "") {
      setSubmitError("Notes are required for Other payments.");
      return;
    }
    if (requiresRequiredBy(paymentType) && requiredBy.trim() === "") {
      setSubmitError(
        "Required by date is required for second deposits and final balances.",
      );
      return;
    }
    if (requiresRequiredBy(paymentType) && !parseDateOnly(requiredBy)) {
      setSubmitError("Enter a valid required by date.");
      return;
    }
    if (requiresArtistHours(paymentType) && artistHours.trim() === "") {
      setSubmitError(
        "Artist hours are required for second deposits and final balances.",
      );
      return;
    }
    const parsedArtistHours = Number(artistHours);
    if (
      requiresArtistHours(paymentType) &&
      (!Number.isFinite(parsedArtistHours) || parsedArtistHours <= 0)
    ) {
      setSubmitError("Artist hours must be a finite number greater than 0.");
      return;
    }

    setSubmitError(null);
    try {
      await onCreate({
        amount: parsedAmount,
        paymentType,
        ...(paidAt ? { paidAt } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(requiresRequiredBy(paymentType) && requiredBy.trim()
          ? { requiredBy: toUkDate(requiredBy.trim()) }
          : {}),
        ...(requiresArtistHours(paymentType)
          ? { artistHours: parsedArtistHours }
          : {}),
      });
      setAmount("");
      setPaymentType(undefined);
      setNotes("");
      setRequiredBy("");
      setArtistHours("");
      setSaveMessage("Payment added.");
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Failed to save payment.",
      );
    }
  };

  const startEdit = (payment: OrderPaymentsResponse) => {
    setEditingId(payment.id);
    setEditAmount(String(payment.amount));
    setEditPaymentType(payment.paymentType);
    setEditPaidAt(payment.paidAt ?? "");
    setEditNotes(payment.notes ?? "");
    setEditRequiredBy(toIsoDate(orderRequiredBy ?? ""));
    setEditArtistHours(
      orderArtistHours != null
        ? String(orderArtistHours)
        : getDefaultArtistHours(),
    );
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditAmount("");
    setEditPaymentType("first_deposit");
    setEditPaidAt("");
    setEditNotes("");
    setEditRequiredBy("");
    setEditArtistHours("");
    setEditError(null);
    requestAnimationFrame(() => editTrigger.current?.focus());
  };

  const handleUpdate = async (payment: OrderPaymentsResponse) => {
    setSaveMessage("");
    const parsedAmount = Number(editAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setEditError("Enter a valid amount.");
      return;
    }
    if (!allowsZeroAmount(editPaymentType) && parsedAmount === 0) {
      setEditError("Amount must be greater than 0 for this payment type.");
      return;
    }
    const maxAllowed = maxAllowedForEdit(payment);
    if (maxAllowed != null && parsedAmount > maxAllowed) {
      setEditError("Amount exceeds outstanding balance.");
      return;
    }
    if (hasDuplicateType(editPaymentType, payment.id)) {
      setEditError("That payment type is already recorded.");
      return;
    }
    if (
      requiresFirstDeposit(editPaymentType) &&
      editPaymentType !== payment.paymentType &&
      isPaymentTypeDisabled(editPaymentType, {
        excludeId: payment.id,
        currentType: payment.paymentType,
      })
    ) {
      setEditError(
        "Record first deposit before adding second deposit or final balance.",
      );
      return;
    }
    if (
      isFinalBalance(editPaymentType) &&
      maxAllowed != null &&
      !isZeroRemaining(maxAllowed - parsedAmount)
    ) {
      setEditError("Final balance must clear the remaining total.");
      return;
    }
    if (requiresNotes(editPaymentType) && editNotes.trim() === "") {
      setEditError("Notes are required for Other payments.");
      return;
    }
    if (requiresRequiredBy(editPaymentType) && editRequiredBy.trim() === "") {
      setEditError(
        "Required by date is required for second deposits and final balances.",
      );
      return;
    }
    if (requiresRequiredBy(editPaymentType) && !parseDateOnly(editRequiredBy)) {
      setEditError("Enter a valid required by date.");
      return;
    }
    if (requiresArtistHours(editPaymentType) && editArtistHours.trim() === "") {
      setEditError(
        "Artist hours are required for second deposits and final balances.",
      );
      return;
    }
    const parsedEditArtistHours = Number(editArtistHours);
    if (
      requiresArtistHours(editPaymentType) &&
      (!Number.isFinite(parsedEditArtistHours) || parsedEditArtistHours <= 0)
    ) {
      setEditError("Artist hours must be a finite number greater than 0.");
      return;
    }

    setEditError(null);
    try {
      await onUpdate({
        id: payment.id,
        data: {
          amount: parsedAmount,
          paymentType: editPaymentType,
          ...(editPaidAt ? { paidAt: editPaidAt } : {}),
          ...(editNotes.trim() ? { notes: editNotes.trim() } : {}),
          ...(requiresRequiredBy(editPaymentType) && editRequiredBy.trim()
            ? { requiredBy: toUkDate(editRequiredBy.trim()) }
            : {}),
          ...(requiresArtistHours(editPaymentType)
            ? { artistHours: parsedEditArtistHours }
            : {}),
        },
      });
      cancelEdit();
      setSaveMessage("Payment updated.");
    } catch (error) {
      setEditError(
        error instanceof Error ? error.message : "Failed to update payment.",
      );
    }
  };

  const orderedPayments = payments.slice().sort((left, right) => {
    const leftRank = PAYMENT_HISTORY_ORDER.indexOf(left.paymentType);
    const rightRank = PAYMENT_HISTORY_ORDER.indexOf(right.paymentType);
    if (leftRank === rightRank) return 0;
    if (leftRank === -1) return 1;
    if (rightRank === -1) return -1;
    return leftRank - rightRank;
  });

  return (
    <Card className={styles.card}>
      <Flex direction="column" gap="4">
        <Flex justify="between" align="baseline" wrap="wrap" gap="2">
          <Heading as="h2" size="4">Payments</Heading>
          {outstandingLabel && (
            <Text size="2" color="gray" weight="bold">
              Outstanding balance (incl. VAT): {outstandingLabel}
            </Text>
          )}
        </Flex>

        <form
          aria-label="Add payment"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!inputsDisabled) void handleSubmit();
          }}
        >
          <HeightTransition
            layoutKey={`${paymentShowsRequiredBy}-${paymentShowsArtistHours}`}
            className={styles.heightTransition}
            contentClassName={styles.formGrid}
          >
            <div className={styles.field}>
              <label htmlFor={`${formId}-amount`}>Amount paid</label>
              <TextField.Root
                id={`${formId}-amount`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={inputsDisabled}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={`${formId}-type`}>Payment type</label>
              <Select.Root
                value={paymentType ?? ""}
                onValueChange={(value) => handlePaymentTypeChange(value as OrderPaymentsPaymentTypeOptions)}
                disabled={inputsDisabled}
              >
                <Select.Trigger id={`${formId}-type`} placeholder="Select payment type" />
                <Select.Content>
                  {PAYMENT_TYPE_OPTIONS.map((option) => (
                    <Select.Item key={option} value={option} disabled={isPaymentTypeDisabled(option)}>
                      {formatSnakeCase(option)}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </div>
            <div className={styles.field}>
              <span>Paid date</span>
              <PaymentDatePicker
                label="Paid date"
                value={paidAt}
                onChange={setPaidAt}
                placeholder="Pick date"
                disabled={inputsDisabled}
              />
            </div>
            {paymentShowsRequiredBy && (
              <div className={styles.field}>
                <span>Required by</span>
                <PaymentDatePicker
                  label="Required by"
                  value={requiredBy}
                  onChange={setRequiredBy}
                  placeholder="Pick date"
                  disabled={inputsDisabled}
                  allowClear
                />
              </div>
            )}
            {paymentShowsArtistHours && (
              <div className={styles.field}>
                <label htmlFor={`${formId}-artist-hours`}>Artist hours</label>
                <TextField.Root
                  id={`${formId}-artist-hours`}
                  type="number"
                  min="0"
                  step="0.1"
                  value={artistHours}
                  onChange={(event) => setArtistHours(event.target.value)}
                  disabled={inputsDisabled}
                />
              </div>
            )}
            <div className={`${styles.field} ${styles.notes}`}>
              <label htmlFor={`${formId}-notes`}>Notes</label>
              <TextField.Root
                id={`${formId}-notes`}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={inputsDisabled}
              />
            </div>
          </HeightTransition>
          {submitError && <p className={styles.error} role="alert">{submitError}</p>}
          <div className={styles.actions}>
            <Button type="submit" disabled={inputsDisabled}>
              {isSaving && !editingId ? "Saving…" : "Add payment"}
            </Button>
          </div>
        </form>

        {disabled && <Text size="1" color="gray">Payments are disabled for cancelled orders.</Text>}
        <p role="status" className={styles.saveMessage}>{saveMessage}</p>

        <section className={styles.history} aria-labelledby={historyHeadingId}>
          <Heading as="h3" id={historyHeadingId} size="3">Payment history</Heading>
          {isLoading ? (
            <Text as="p" role="status" size="2" color="gray">Loading payment history…</Text>
          ) : isError ? (
            <Text as="p" role="status" size="2" color="red">Failed to load payment history.</Text>
          ) : !hasPayments ? (
            <Text as="p" size="2" color="gray">No payments recorded yet.</Text>
          ) : (
            <ul className={styles.historyList} role="list">
              {orderedPayments.map((payment) => {
                const displayDate = payment.paidAt || payment.created || "";
                const isEditing = editingId === payment.id;
                const showsConfirmationDetails =
                  payment.paymentType === "second_deposit" ||
                  (payment.paymentType === "final_balance" && !hasSecondDeposit);
                const label = formatSnakeCase(payment.paymentType);
                const rowId = `${formId}-payment-${payment.id}`;

                return (
                  <li key={payment.id}>
                    <article className={styles.historyItem} aria-labelledby={`${rowId}-title`}>
                      <header className={styles.historyItemHeader}>
                        <div>
                          <h4 id={`${rowId}-title`}>{label}</h4>
                          {displayDate && <p>{formatDate(displayDate)}</p>}
                        </div>
                        <strong>{formatCurrency(payment.amount) ?? payment.amount}</strong>
                        <Button
                          className={styles.editButton}
                          type="button"
                          variant="outline"
                          size="1"
                          hidden={isEditing}
                          aria-label={`Edit ${label.toLowerCase()} payment`}
                          onClick={(event) => {
                            editTrigger.current = event.currentTarget;
                            startEdit(payment);
                          }}
                          disabled={inputsDisabled}
                        >
                          Edit
                        </Button>
                      </header>
                      <HeightTransition
                        layoutKey={isEditing ? editPaymentFields : "details"}
                        className={styles.heightTransition}
                        contentClassName={styles.historyContent}
                      >
                        {isEditing ? (
                          <form
                            className={styles.editForm}
                            aria-label={`Edit ${label.toLowerCase()} payment`}
                            noValidate
                            onSubmit={(event) => {
                              event.preventDefault();
                              if (!inputsDisabled) void handleUpdate(payment);
                            }}
                          >
                            <div className={styles.formGrid}>
                              <div className={styles.field}>
                                <label htmlFor={`${rowId}-amount`}>Edit amount paid</label>
                                <TextField.Root
                                  id={`${rowId}-amount`}
                                  ref={editAmountInput}
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="0.01"
                                  value={editAmount}
                                  onChange={(event) => setEditAmount(event.target.value)}
                                  disabled={inputsDisabled}
                                />
                              </div>
                              <div className={styles.field}>
                                <label htmlFor={`${rowId}-type`}>Edit payment type</label>
                                <Select.Root
                                  value={editPaymentType}
                                  onValueChange={(value) => handleEditPaymentTypeChange(value as OrderPaymentsPaymentTypeOptions)}
                                  disabled={inputsDisabled}
                                >
                                  <Select.Trigger id={`${rowId}-type`} />
                                  <Select.Content>
                                    {PAYMENT_TYPE_OPTIONS.map((option) => (
                                      <Select.Item
                                        key={option}
                                        value={option}
                                        disabled={isPaymentTypeDisabled(option, {
                                          excludeId: payment.id,
                                          currentType: payment.paymentType,
                                        })}
                                      >
                                        {formatSnakeCase(option)}
                                      </Select.Item>
                                    ))}
                                  </Select.Content>
                                </Select.Root>
                              </div>
                              <div className={styles.field}>
                                <span>Edit paid date</span>
                                <PaymentDatePicker
                                  label="Edit paid date"
                                  value={editPaidAt}
                                  onChange={setEditPaidAt}
                                  placeholder="Pick date"
                                  disabled={inputsDisabled}
                                />
                              </div>
                              {requiresRequiredBy(editPaymentType) && (
                                <div className={styles.field}>
                                  <span>Edit required by</span>
                                  <PaymentDatePicker
                                    label="Edit required by"
                                    value={editRequiredBy}
                                    onChange={setEditRequiredBy}
                                    placeholder="Pick date"
                                    disabled={inputsDisabled}
                                    allowClear
                                  />
                                </div>
                              )}
                              {requiresArtistHours(editPaymentType) && (
                                <div className={styles.field}>
                                  <label htmlFor={`${rowId}-artist-hours`}>Edit artist hours</label>
                                  <TextField.Root
                                    id={`${rowId}-artist-hours`}
                                    type="number"
                                    min="0"
                                    step="0.1"
                                    value={editArtistHours}
                                    onChange={(event) => setEditArtistHours(event.target.value)}
                                    disabled={inputsDisabled}
                                  />
                                </div>
                              )}
                              <div className={`${styles.field} ${styles.notes}`}>
                                <label htmlFor={`${rowId}-notes`}>Edit notes</label>
                                <TextField.Root
                                  id={`${rowId}-notes`}
                                  value={editNotes}
                                  onChange={(event) => setEditNotes(event.target.value)}
                                  disabled={inputsDisabled}
                                />
                              </div>
                            </div>
                            {editError && <p className={styles.error} role="alert">{editError}</p>}
                            <div className={styles.actions}>
                              <Button type="button" variant="outline" onClick={cancelEdit} disabled={inputsDisabled}>
                                Cancel
                              </Button>
                              <Button type="submit" disabled={inputsDisabled}>
                                {isSaving ? "Saving…" : "Save"}
                              </Button>
                            </div>
                          </form>
                        ) : (payment.notes || (showsConfirmationDetails && (orderRequiredBy || orderArtistHours != null))) && (
                          <dl className={styles.historyDetails}>
                            {showsConfirmationDetails && orderRequiredBy && (
                              <div><dt>Required by</dt><dd>{orderRequiredBy}</dd></div>
                            )}
                            {showsConfirmationDetails && orderArtistHours != null && (
                              <div><dt>Artist hours</dt><dd>{orderArtistHours}</dd></div>
                            )}
                            {payment.notes && <div className={styles.notes}><dt>Notes</dt><dd>{payment.notes}</dd></div>}
                          </dl>
                        )}
                      </HeightTransition>
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </Flex>
    </Card>
  );
};

export default OrderPaymentsCard;
