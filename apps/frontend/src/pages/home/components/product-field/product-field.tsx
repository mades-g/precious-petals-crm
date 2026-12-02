import { useId, type ReactNode } from "react";

import styles from "../../product-fields.module.css";

type FieldControlProps = {
  id: string;
  className: string;
  "aria-required"?: true;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

type ProductFieldProps = {
  label: string;
  required?: boolean;
  error?: string;
  children: (attributes: FieldControlProps) => ReactNode;
};

export default function ProductField({
  label,
  required,
  error,
  children,
}: ProductFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className={styles.field}>
      <label htmlFor={id}>
        {label}
        {required && <span className={styles.required} aria-hidden="true"> *</span>}
      </label>
      {children({
        id,
        className: styles.control,
        "aria-required": required || undefined,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : undefined,
      })}
      {error && <p id={errorId} className={styles.error}>{error}</p>}
    </div>
  );
}
