import { useId, useState, type ReactNode } from "react";
import { CalendarIcon } from "@radix-ui/react-icons";
import { Button, Checkbox, Popover, Select, TextField } from "@radix-ui/themes";
import { Controller, useFormContext } from "react-hook-form";
import { DayPicker } from "react-day-picker";
import { enGB } from "react-day-picker/locale";
import "react-day-picker/style.css";

import HeightTransition from "@/components/height-transition/height-transition";
import {
  CUSTOMERS_HOW_RECOMMENDED_OPTIONS,
  CUSTOMERS_TITLE_OPTIONS,
} from "@/services/pb/constants";
import { formatDate, parseDateOnly, toDateOnlyValue } from "@/utils";

import type { CreateOrderFormValues } from "../create-new-customer-form/create-new-customer-form";
import dialogStyles from "../create-new-order-modal/order-form-dialog.module.css";
import styles from "./customer-data.module.css";

type CustomerDataProps = {
  nextOrderNo?: number;
};

type FieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
};

type FieldProps = {
  label: string;
  required?: boolean;
  optional?: boolean;
  error?: string;
  children: (props: FieldControlProps) => ReactNode;
};

function Field({ label, required, optional, error, children }: FieldProps) {
  const id = useId();
  const descriptionId = `${id}-error`;

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && <span className={styles.required} aria-hidden="true"> *</span>}
        {optional && <span className={styles.optional}> (optional)</span>}
      </label>
      {children({
        id,
        "aria-describedby": error ? descriptionId : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error && <p id={descriptionId} className={styles.error} role="alert">{error}</p>}
    </div>
  );
}

type AddressKind = "billing" | "delivery";

function AddressFields({ kind }: { kind: AddressKind }) {
  const { register, getValues, formState: { errors } } = useFormContext<CreateOrderFormValues>();
  const addressLine1 = `${kind}AddressLine1` as const;
  const addressLine2 = `${kind}AddressLine2` as const;
  const town = `${kind}Town` as const;
  const county = `${kind}County` as const;
  const postcode = `${kind}Postcode` as const;
  const validation = (fieldLabel: string) => {
    if (kind === "billing") return { required: `Billing ${fieldLabel} is required` };
    return {
      validate: (value: string | undefined) =>
        getValues("deliverySameAsBilling") ||
        Boolean(value?.trim()) ||
        `Delivery ${fieldLabel} is required`,
    };
  };
  const autocomplete = kind === "delivery" ? "shipping" : "billing";

  return (
    <div className={styles.addressGrid}>
      <div className={styles.addressLine}>
        <Field label="Address line 1" required error={errors[addressLine1]?.message}>
          {(props) => (
            <TextField.Root
              {...props}
              autoComplete={`${autocomplete} address-line1`}
              aria-required="true"
              {...register(addressLine1, validation("address line 1"))}
            />
          )}
        </Field>
      </div>
      <div className={styles.addressLine}>
        <Field label="Address line 2" optional>
          {(props) => (
            <TextField.Root {...props} autoComplete={`${autocomplete} address-line2`} {...register(addressLine2)} />
          )}
        </Field>
      </div>
      <div className={styles.locality}>
        <Field label="Town" required error={errors[town]?.message}>
          {(props) => (
            <TextField.Root
              {...props}
              autoComplete={`${autocomplete} address-level2`}
              aria-required="true"
              {...register(town, validation("town"))}
            />
          )}
        </Field>
      </div>
      <div className={styles.locality}>
        <Field label="County" optional>
          {(props) => (
            <TextField.Root {...props} autoComplete={`${autocomplete} address-level1`} {...register(county)} />
          )}
        </Field>
      </div>
      <div className={styles.locality}>
        <Field label="Postcode" required error={errors[postcode]?.message}>
          {(props) => (
            <TextField.Root
              {...props}
              autoComplete={`${autocomplete} postal-code`}
              aria-required="true"
              {...register(postcode, validation("postcode"))}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

export default function CustomerData({ nextOrderNo }: CustomerDataProps) {
  const { register, control, watch, formState: { errors } } = useFormContext<CreateOrderFormValues>();
  const deliverySameAsBilling = watch("deliverySameAsBilling");
  const sameAddressId = useId();
  const [calendarOpen, setCalendarOpen] = useState(false);

  return (
    <div className={styles.customerData}>
      <fieldset className={styles.group}>
        <legend>Contact</legend>
        <div className={styles.detailsGrid}>
          <Controller
            name="title"
            control={control}
            render={({ field }) => (
              <div className={styles.titleGroup}>
                <Field label="Title" optional>
                  {(props) => (
                    <Select.Root
                      value={CUSTOMERS_TITLE_OPTIONS.find((title) => title === field.value) ?? ""}
                      onValueChange={field.onChange}
                    >
                      <Select.Trigger {...props} placeholder="Choose" />
                      <Select.Content>
                        {CUSTOMERS_TITLE_OPTIONS.map((title) => (
                          <Select.Item key={title} value={title}>{title}</Select.Item>
                        ))}
                      </Select.Content>
                    </Select.Root>
                  )}
                </Field>
                <Field label="Custom title" optional error={errors.title?.message}>
                  {(props) => (
                    <TextField.Root
                      {...props}
                      name={field.name}
                      ref={field.ref}
                      value={field.value ?? ""}
                      onChange={(event) => field.onChange(event.target.value)}
                      onBlur={field.onBlur}
                    />
                  )}
                </Field>
              </div>
            )}
          />
          <Field label="First name" required error={errors.firstName?.message}>
            {(props) => (
              <TextField.Root
                {...props}
                autoComplete="given-name"
                aria-required="true"
                {...register("firstName", { required: "First name is required" })}
              />
            )}
          </Field>
          <Field label="Surname" required error={errors.surname?.message}>
            {(props) => (
              <TextField.Root
                {...props}
                autoComplete="family-name"
                aria-required="true"
                {...register("surname", { required: "Surname is required" })}
              />
            )}
          </Field>
          <Field label="Email" required error={errors.email?.message}>
            {(props) => (
              <TextField.Root
                {...props}
                type="email"
                autoComplete="email"
                aria-required="true"
                {...register("email", {
                  required: "Email is required",
                  pattern: { value: /\S+@\S+\.\S+/, message: "Please enter a valid email" },
                })}
              />
            )}
          </Field>
          <Field label="Telephone" required error={errors.telephone?.message}>
            {(props) => (
              <TextField.Root
                {...props}
                type="tel"
                autoComplete="tel"
                aria-required="true"
                {...register("telephone", {
                  required: "Telephone is required",
                  pattern: { value: /^(?:0|\+44)(?:\d\s?){9,10}$/, message: "Please enter a valid UK number" },
                })}
              />
            )}
          </Field>
          <Field label="How recommended" required error={errors.howRecommended?.message}>
            {(props) => (
              <Controller
                name="howRecommended"
                control={control}
                rules={{ required: "Please select a source" }}
                render={({ field }) => (
                  <Select.Root value={field.value || ""} onValueChange={field.onChange}>
                    <Select.Trigger {...props} ref={field.ref} aria-required="true" onBlur={field.onBlur} placeholder="Choose a source" />
                    <Select.Content>
                      {CUSTOMERS_HOW_RECOMMENDED_OPTIONS.map((option) => (
                        <Select.Item key={option} value={option}>{option}</Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                )}
              />
            )}
          </Field>
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{nextOrderNo ? "Occasion" : "Order and occasion"}</legend>
        <div className={styles.detailsGrid}>
          {!nextOrderNo && (
            <Field label="Order number" required error={errors.orderNo?.message}>
              {(props) => (
                <TextField.Root
                  {...props}
                  type="number"
                  inputMode="numeric"
                  aria-required="true"
                  {...register("orderNo", {
                    required: "Order No is required",
                    min: { message: "Min 1", value: 1 },
                    valueAsNumber: true,
                  })}
                />
              )}
            </Field>
          )}
          <Field label="Occasion date" required error={errors.occasionDate?.message}>
            {(props) => (
              <Controller
                name="occasionDate"
                control={control}
                rules={{ required: "Occasion date is required" }}
                render={({ field }) => {
                  const selected = field.value ? parseDateOnly(field.value) : undefined;
                  return (
                    <Popover.Root open={calendarOpen} onOpenChange={setCalendarOpen}>
                      <Popover.Trigger>
                        <Button {...props} ref={field.ref} type="button" variant="outline" className={styles.dateTrigger}>
                          <CalendarIcon aria-hidden="true" />
                          {field.value ? formatDate(field.value) : "Choose a date"}
                        </Button>
                      </Popover.Trigger>
                      <Popover.Content className={styles.calendar} collisionPadding={8}>
                        <DayPicker
                          locale={enGB}
                          mode="single"
                          defaultMonth={selected}
                          selected={selected}
                          onSelect={(date) => {
                            field.onChange(date ? toDateOnlyValue(date) : "");
                            setCalendarOpen(false);
                          }}
                        />
                      </Popover.Content>
                    </Popover.Root>
                  );
                }}
              />
            )}
          </Field>
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>Billing address</legend>
        <AddressFields kind="billing" />
      </fieldset>

      <fieldset className={styles.group}>
        <legend>Delivery address</legend>
        <Controller
          name="deliverySameAsBilling"
          control={control}
          render={({ field }) => (
            <div className={styles.checkbox}>
              <Checkbox
                id={sameAddressId}
                ref={field.ref}
                checked={Boolean(field.value)}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
              <label htmlFor={sameAddressId}>Same as billing address</label>
            </div>
          )}
        />
        <HeightTransition
          layoutKey={deliverySameAsBilling ? "same" : "separate"}
          className={dialogStyles.heightTransition}
          contentClassName={styles.deliveryAddress}
        >
          {!deliverySameAsBilling && <AddressFields kind="delivery" />}
        </HeightTransition>
      </fieldset>
    </div>
  );
}
