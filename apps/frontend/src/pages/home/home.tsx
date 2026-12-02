import { useMemo, useRef, useState } from "react";
import {
  ArrowDownIcon,
  ArrowTopRightIcon,
  CalendarIcon,
  Cross2Icon,
  DotsHorizontalIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from "@radix-ui/react-icons";
import { DropdownMenu } from "@radix-ui/themes";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearchParams } from "react-router";

import {
  getReadyContactedOrderIds,
  READY_CONTACT_QUERY_KEY,
} from "@/api/get-ready-contacted-orders";
import { getCustomers, type NormalisedCustomer } from "@/api/get-customers";
import { getReadyPaymentBalances } from "@/api/order-payments";
import { useAuth } from "@/auth/hooks/use-auth";
import HeightTransition from "@/components/height-transition/height-transition";
import { OrderStageBadge, PaymentStatusBadge } from "@/pages/order/components/OrderStatusBadges";

import CreateNewOrderModal, {
  type FormStage,
} from "./components/create-new-order-modal/create-new-order-modal";
import { buildCustomerFormDefaults } from "./components/create-new-order-modal/create-new-order-modal.utils";
import ExportOrdersModal from "./components/export-orders-modal/export-orders-modal";
import OrderItemSummary from "./components/order-item-summary/order-item-summary";
import {
  WORKLIST_VIEWS,
  buildOrderWorklist,
  filterOrderWorklist,
  getOrderWorklistCounts,
  readWorklistView,
  type WorklistRow,
  type WorklistView,
} from "./order-worklist";

import styles from "./order-worklist.module.css";

export type ModalMode = "create" | "edit";

const studioDateLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const dueDateLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const emptyViewMessage: Record<WorklistView, string> = {
  all: "New orders will appear here.",
  overdue: "No active orders are past their deadline.",
  "due-soon": "No active orders are due in the next seven days.",
  awaiting: "No active orders are waiting for a choice or deposit.",
  "ready-to-contact": "All ready orders have a recorded customer contact.",
};

const editOptions: { stage: FormStage; label: string }[] = [
  { stage: "customer_data", label: "Edit customer details" },
  { stage: "bouquet_data", label: "Edit bouquet details" },
  { stage: "paperweight_data", label: "Edit paperweight details" },
];

const searchForView = (view: WorklistView) => view === "all" ? "" : `view=${view}`;

const labelForDeadline = (row: WorklistRow) => {
  if (row.views.includes("overdue") && row.daysUntilDue != null) {
    const days = -row.daysUntilDue;
    return days === 1 ? "1 day overdue" : `${days} days overdue`;
  }
  if (!row.views.includes("due-soon")) return null;
  if (row.daysUntilDue === 0) return "Due today";
  if (row.daysUntilDue === 1) return "Due tomorrow";
  return `In ${row.daysUntilDue} days`;
};

const OrderRow = ({
  row,
  worklistSearch,
  worklistQuery,
  onEdit,
}: {
  row: WorklistRow;
  worklistSearch: string;
  worklistQuery: string;
  onEdit: (customer: NormalisedCustomer, stage: FormStage, opener: HTMLElement | null) => void;
}) => {
  const { customer, order, dueDate, nextAction } = row;
  const editTrigger = useRef<HTMLButtonElement>(null);
  const editFormOpening = useRef(false);
  const deadlineLabel = labelForDeadline(row);
  const orderPath = `/order/${order.orderId}`;
  const worklistState = { worklistSearch, worklistQuery };
  const canEdit =
    order.orderStatus !== "left_the_studio" ||
    order.paymentStatus !== "final_balance_paid";

  return (
    <tr role="row">
      <th role="rowheader" scope="row" className={styles.orderCell}>
        <Link
          className={styles.orderLink}
          to={orderPath}
          state={worklistState}
          aria-label={`Open order #${order.orderNo}`}
        >
          #{order.orderNo}
          <ArrowTopRightIcon aria-hidden="true" />
        </Link>
      </th>
      <td role="cell" className={styles.customerCell}>
        <span className={styles.customerName}>{customer.displayName || "Unnamed customer"}</span>
        <span className={styles.secondary}>{customer.email || customer.phoneNumber}</span>
      </td>
      <td role="cell" className={styles.deadlineCell}>
        <span className={styles.mobileLabel} aria-hidden="true">Required by</span>
        {dueDate ? (
          <time dateTime={dueDate}>{dueDateLabel.format(new Date(dueDate))}</time>
        ) : (
          <span className={styles.secondary}>Not set</span>
        )}
        {deadlineLabel && (
          <span className={styles.deadlineNote} data-overdue={row.views.includes("overdue")}>
            {deadlineLabel}
          </span>
        )}
      </td>
      <td role="cell" className={styles.stageCell}>
        <span className={styles.mobileLabel} aria-hidden="true">Stage</span>
        <OrderStageBadge status={order.orderStatus} />
      </td>
      <td role="cell" className={styles.paymentCell}>
        <span className={styles.mobileLabel} aria-hidden="true">Payment</span>
        <PaymentStatusBadge status={order.paymentStatus} />
      </td>
      <td role="cell" className={styles.nextCell}>
        <span className={styles.mobileLabel} aria-hidden="true">Next action</span>
        {nextAction.id === "none" ? nextAction.label : (
          <Link
            to={`${orderPath}#order-next`}
            state={worklistState}
            className={styles.nextAction}
            aria-label={`${nextAction.label} for order #${order.orderNo}`}
          >
            {nextAction.label}
            <ArrowTopRightIcon aria-hidden="true" />
          </Link>
        )}
      </td>
      <td role="cell" className={styles.itemsCell}>
        <span className={styles.mobileLabel} aria-hidden="true">Items</span>
        <OrderItemSummary frames={order.frameOrder ?? []} paperweight={order.paperWeightOrder} />
      </td>
      <td role="cell" className={styles.menuCell}>
        {canEdit && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <button ref={editTrigger} type="button" className={styles.iconButton} aria-label={`Edit options for order #${order.orderNo}`}>
                <DotsHorizontalIcon aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content
              align="end"
              onCloseAutoFocus={(event) => {
                if (editFormOpening.current) {
                  event.preventDefault();
                  editFormOpening.current = false;
                }
              }}
            >
              {editOptions.map(({ stage, label }) => (
                <DropdownMenu.Item
                  key={stage}
                  onSelect={() => {
                    editFormOpening.current = true;
                    onEdit(customer, stage, editTrigger.current);
                  }}
                >
                  {label}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        )}
      </td>
    </tr>
  );
};

const Home = () => {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const activeView = readWorklistView(params.get("view"));
  const worklistSearch = searchForView(activeView);
  const search = typeof state?.worklistQuery === "string" ? state.worklistQuery : "";
  const [modalOpen, setModalOpen] = useState(false);
  const [currentFormStage, setCurrentFormStage] = useState<FormStage>("customer_data");
  const [editingCustomer, setEditingCustomer] = useState<NormalisedCustomer | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [orderFormOpener, setOrderFormOpener] = useState<HTMLElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const { isAuthed, loading: isAuthLoading } = useAuth();

  const orders = useQuery({
    queryKey: ["customers", "order-worklist"],
    queryFn: () => getCustomers({}),
  });
  const hasReadyOrders = Boolean(orders.data?.some(({ orderDetails }) => orderDetails?.orderStatus === "ready"));
  const contacts = useQuery({
    queryKey: READY_CONTACT_QUERY_KEY,
    queryFn: getReadyContactedOrderIds,
    enabled: hasReadyOrders,
  });
  const contactsAvailable = !hasReadyOrders || (!contacts.isError && contacts.data != null);
  const needsReadyBalances = contactsAvailable && Boolean(orders.data?.some(({ orderDetails }) =>
    orderDetails?.orderStatus === "ready" &&
    orderDetails.paymentStatus === "final_balance_paid" &&
    contacts.data?.includes(orderDetails.orderId),
  ));
  const { data: outstandingPenceByOrder } = useQuery({
    queryKey: ["customers", "ready-payment-balances"],
    queryFn: getReadyPaymentBalances,
    enabled: needsReadyBalances,
  });
  const rows = useMemo(
    () => buildOrderWorklist(orders.data ?? [], {
      contactedOrderIds: contactsAvailable ? new Set(contacts.data) : undefined,
      outstandingPenceByOrder,
    }),
    [orders.data, contacts.data, contactsAvailable, outstandingPenceByOrder],
  );
  const counts = getOrderWorklistCounts(rows);
  const results = filterOrderWorklist(rows, activeView, search);
  const latestOrderNumber = orders.data?.find(({ orderDetails }) => orderDetails?.orderNo)?.orderDetails?.orderNo;
  const formDefaults = useMemo(
    () => editingCustomer ? buildCustomerFormDefaults(editingCustomer) : null,
    [editingCustomer],
  );
  const openingContactView = activeView === "ready-to-contact" && !contactsAvailable;
  const loading = orders.isPending || (openingContactView && contacts.isPending);
  const loadError = orders.isError || (openingContactView && contacts.isError);
  const searchActive = Boolean(search.trim());

  const updateSearch = (value: string) => {
    setParams(worklistSearch, {
      replace: true,
      preventScrollReset: true,
      state: { worklistQuery: value },
    });
  };

  const clearSearch = () => {
    updateSearch("");
    searchInput.current?.focus();
  };

  const hrefForView = (view: WorklistView) => {
    const query = searchForView(view);
    return query ? `?${query}` : "/";
  };

  const openOrderForm = (customer: NormalisedCustomer | null, stage: FormStage, opener: HTMLElement | null) => {
    setOrderFormOpener(opener);
    setEditingCustomer(customer);
    setCurrentFormStage(stage);
    setModalOpen(true);
  };

  return (
    <main className={styles.page} aria-labelledby="orders-heading" tabIndex={-1}>
      <header className={styles.hero}>
        <div className={styles.heroContent}>
          <p className={styles.studioDate}><CalendarIcon aria-hidden="true" />{studioDateLabel.format(new Date())}</p>
          <h1 id="orders-heading">Orders</h1>
          <p className={styles.heroDescription}>Track deadlines, deposits and customer follow-ups.</p>
          <div className={styles.heroActions}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={(event) => openOrderForm(null, "customer_data", event.currentTarget)}
            >
              <PlusIcon aria-hidden="true" /> New order
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setExportOpen(true)}
              disabled={!isAuthed || isAuthLoading}
            >
              <ArrowDownIcon aria-hidden="true" /> Export XLSX
            </button>
          </div>
        </div>
      </header>

      <section className={styles.panel} aria-label="Orders worklist">
        <nav className={styles.views} aria-label="Order views">
          {WORKLIST_VIEWS.map(({ id, label }) => (
            <Link
              key={id}
              className={styles.viewLink}
              aria-current={activeView === id ? "page" : undefined}
              preventScrollReset
              to={hrefForView(id)}
              state={{ worklistQuery: search }}
            >
              {label}
              {!orders.isPending && !orders.isError && (
                <span className={styles.viewCount}>
                  {id === "ready-to-contact" && !contactsAvailable ? "–" : counts[id]}
                </span>
              )}
            </Link>
          ))}
        </nav>

        <div className={styles.toolbar}>
          <div className={styles.searchBox} role="search" aria-label="Orders">
            <MagnifyingGlassIcon aria-hidden="true" />
            <input
              ref={searchInput}
              aria-label="Search orders"
              aria-describedby="orders-search-hint"
              type="search"
              placeholder="Order number, name, email or phone"
              value={search}
              onChange={(event) => updateSearch(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && search) {
                  event.preventDefault();
                  clearSearch();
                }
              }}
            />
            <span id="orders-search-hint" className={styles.visuallyHidden}>
              Search by order number, customer name, email or phone. Press Escape to clear.
            </span>
            {search && (
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Clear search"
                onClick={clearSearch}
              >
                <Cross2Icon aria-hidden="true" />
              </button>
            )}
          </div>
          <p className={styles.resultCount} role="status">
            {!loading && !loadError && `${results.length} ${results.length === 1 ? "order" : "orders"}`}
            {!loading && !loadError && searchActive && results.length === 0 && (
              <span className={styles.visuallyHidden}>. No matching orders.</span>
            )}
          </p>
        </div>

        <HeightTransition layoutKey={search} fadeKey={activeView} className={styles.results} cancelOnFocus>
          {loading ? (
            <p className={styles.state} role="status">Loading {openingContactView ? "customer contact history" : "orders"}…</p>
          ) : loadError ? (
            <div className={styles.state} role="alert">
              <h2>{orders.isError ? "Couldn’t load orders" : "Couldn’t load contact history"}</h2>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => void (orders.isError ? orders.refetch() : contacts.refetch())}
              >
                Try again
              </button>
            </div>
          ) : results.length === 0 ? (
            <div className={styles.state}>
              <h2>{searchActive ? "No matching orders" : activeView === "all" ? "No orders yet" : "You’re all caught up"}</h2>
              <p>{searchActive ? "Try a different order number, name, email or phone." : emptyViewMessage[activeView]}</p>
              {searchActive && (
                <button type="button" className={styles.secondaryButton} onClick={clearSearch}>
                  Clear search
                </button>
              )}
            </div>
          ) : (
            <table className={styles.table} aria-label="Orders" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">Order</th>
                  <th role="columnheader" scope="col">Customer</th>
                  <th role="columnheader" scope="col">Required by</th>
                  <th role="columnheader" scope="col">Stage</th>
                  <th role="columnheader" scope="col">Payment</th>
                  <th role="columnheader" scope="col">Next action</th>
                  <th role="columnheader" scope="col">Items</th>
                  <th role="columnheader" scope="col"><span className={styles.visuallyHidden}>Edit options</span></th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {results.map((row) => (
                  <OrderRow
                    key={row.order.orderId}
                    row={row}
                    worklistSearch={worklistSearch}
                    worklistQuery={search}
                    onEdit={openOrderForm}
                  />
                ))}
              </tbody>
            </table>
          )}
        </HeightTransition>
      </section>

      <CreateNewOrderModal
        modalMode={editingCustomer ? "edit" : "create"}
        isModalOpen={modalOpen}
        nextOrderNo={latestOrderNumber}
        onCancel={() => setModalOpen(false)}
        setCurrentFormStage={setCurrentFormStage}
        currentFormStage={currentFormStage}
        currentCustomerForm={formDefaults}
        returnFocusTo={orderFormOpener}
      />
      <ExportOrdersModal open={exportOpen} onOpenChange={setExportOpen} canExport={isAuthed} />
    </main>
  );
};

export default Home;
