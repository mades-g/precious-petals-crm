import InlineToggle from "./InlineToggle";

import styles from "../order-detail.module.css";

type ProductionCheck = {
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
};

export default function OrderProductionChecklist({
  checks,
  error,
}: {
  checks: ProductionCheck[];
  error?: string | null;
}) {
  if (!checks.length) return null;

  return (
    <section
      id="order-production"
      tabIndex={-1}
      aria-labelledby="order-production-heading"
      className={styles.panel}
    >
      <header className={styles.panelHeading}>
        <h2 id="order-production-heading">Production checklist</h2>
        <span>{checks.filter((check) => check.checked).length} of {checks.length} complete</span>
      </header>
      <ul className={styles.checklist} role="list">
        {checks.map(({ id, ...control }) => (
          <li key={id}>
            <InlineToggle {...control} />
          </li>
        ))}
      </ul>
      {error && <p className={styles.checklistError} role="alert">{error}</p>}
    </section>
  );
}
