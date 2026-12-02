import { ArrowLeftIcon, ArrowRightIcon } from "@radix-ui/react-icons";

import styles from "../create-new-order-modal/order-form-dialog.module.css";

type ModalFooterProps = {
  formId: string;
  submitLabel: string;
  onCancel: () => void;
  onBack?: () => void;
  isSaving: boolean;
  isFinal: boolean;
  message?: string | null;
};

export default function ModalFooter({
  formId,
  submitLabel,
  onCancel,
  onBack,
  isSaving,
  isFinal,
  message,
}: ModalFooterProps) {
  return (
    <footer className={styles.footer}>
      {message && <p className={styles.error} role="alert">{message}</p>}
      <div className={styles.footerActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onBack ?? onCancel}
          disabled={isSaving}
        >
          {onBack && <ArrowLeftIcon aria-hidden="true" />}
          {onBack ? "Back" : "Cancel"}
        </button>
        <button
          type="submit"
          className={styles.primaryButton}
          form={formId}
          disabled={isSaving}
        >
          {isSaving ? "Saving…" : submitLabel}
          {!isFinal && <ArrowRightIcon aria-hidden="true" />}
        </button>
      </div>
    </footer>
  );
}
