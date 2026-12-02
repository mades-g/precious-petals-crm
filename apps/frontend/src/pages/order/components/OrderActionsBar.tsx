import { DotsHorizontalIcon } from "@radix-ui/react-icons";
import { DropdownMenu } from "@radix-ui/themes";
import { useRef } from "react";

import type { OrdersOrderStatusOptions } from "@/services/pb/types";
import { formatSnakeCase } from "@/utils";
import { MANUAL_ORDER_STATUS_OPTIONS } from "@/utils/orderStatus";

import styles from "../order-detail.module.css";

type OrderActionsBarProps = {
  orderStatus: OrdersOrderStatusOptions;
  onOpenEmailActions: () => void;
  onOpenSms: () => void;
  onOpenSmsLogs: () => void;
  onEditCustomer: (trigger: HTMLButtonElement | null) => void;
  editCustomerDisabled: boolean;
  onUpdateStatus: (status: OrdersOrderStatusOptions) => void;
  isUpdatingStatus: boolean;
  isStatusDisabled: (status: OrdersOrderStatusOptions) => boolean;
  emailDisabled: boolean;
  smsDisabled: boolean;
  onDelete: () => void;
  isDeleting: boolean;
  showDelete: boolean;
};

const OrderActionsBar = ({
  orderStatus,
  onOpenEmailActions,
  onOpenSms,
  onOpenSmsLogs,
  onEditCustomer,
  editCustomerDisabled,
  onUpdateStatus,
  isUpdatingStatus,
  isStatusDisabled,
  emailDisabled,
  smsDisabled,
  onDelete,
  isDeleting,
  showDelete,
}: OrderActionsBarProps) => {
  const moreActions = useRef<HTMLButtonElement>(null);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button ref={moreActions} type="button" className={styles.secondaryButton}>
          <DotsHorizontalIcon aria-hidden="true" /> More actions
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item disabled={editCustomerDisabled} onSelect={() => onEditCustomer(moreActions.current)}>Edit customer details</DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item disabled={emailDisabled} onSelect={onOpenEmailActions}>Email actions</DropdownMenu.Item>
        <DropdownMenu.Item disabled={smsDisabled} onSelect={onOpenSms}>Send SMS</DropdownMenu.Item>
        <DropdownMenu.Item onSelect={onOpenSmsLogs}>SMS logs</DropdownMenu.Item>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger disabled={isUpdatingStatus}>Update order status</DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            {MANUAL_ORDER_STATUS_OPTIONS.map((status) => (
              <DropdownMenu.Item
                key={status}
                onSelect={() => onUpdateStatus(status)}
                disabled={status === orderStatus || isStatusDisabled(status)}
              >
                {formatSnakeCase(status)}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        {showDelete && (
          <>
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red" onSelect={onDelete} disabled={isDeleting}>
              {isDeleting ? "Deleting order…" : "Delete order"}
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

export default OrderActionsBar;
