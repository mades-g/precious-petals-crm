import type { ReactNode } from "react";

type RowProps = {
  label: string;
  children: ReactNode;
};

export default function ReviewDataRow({ label, children }: RowProps) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children == null || children === "" ? "—" : children}</dd>
    </div>
  );
}
