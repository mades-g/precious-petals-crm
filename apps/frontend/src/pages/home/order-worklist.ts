import type { NormalisedCustomer } from "@/api/get-customers";
import {
  getOrderNextAction,
  getOrderWorkflowEligibility,
  type OrderNextAction,
} from "@/pages/order/utils/getOrderNextAction";
import { parseDateOnly } from "@/utils";

export const WORKLIST_VIEWS = [
  { id: "all", label: "All orders" },
  { id: "overdue", label: "Overdue" },
  { id: "due-soon", label: "Due soon" },
  { id: "awaiting", label: "Awaiting choice or deposit" },
  { id: "ready-to-contact", label: "Ready to contact" },
] as const;

export type WorklistView = (typeof WORKLIST_VIEWS)[number]["id"];

type WorklistOrder = NonNullable<NormalisedCustomer["orderDetails"]>;

export type WorklistRow = {
  customer: NormalisedCustomer;
  order: WorklistOrder;
  dueDate?: string;
  daysUntilDue?: number;
  nextAction: OrderNextAction;
  views: WorklistView[];
};

type WorklistContext = {
  contactedOrderIds?: ReadonlySet<string>;
  outstandingPenceByOrder?: Readonly<Record<string, number>>;
};

const STUDIO_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const DAY_MS = 86_400_000;

const worklistDate = (value: string | undefined) => {
  const date = value?.trim() ?? "";
  const uk = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date);
  const iso = uk
    ? `${uk[3]}-${uk[2].padStart(2, "0")}-${uk[1].padStart(2, "0")}`
    : /^(\d{4}-\d{2}-\d{2})(?:$|[T ]\d{2}:\d{2})/.exec(date)?.[1];
  return iso && parseDateOnly(iso) ? iso : undefined;
};

const dayNumber = (isoDate: string) =>
  Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS;

export const buildOrderWorklist = (
  customers: readonly NormalisedCustomer[],
  { contactedOrderIds, outstandingPenceByOrder }: WorklistContext = {},
  now = new Date(),
): WorklistRow[] => {
  const today = worklistDate(STUDIO_DATE_FORMAT.format(now));
  return customers.flatMap((customer) => {
    const order = customer.orderDetails;
    if (!order) return [];

    const dueDate = worklistDate(order.requiredBy);
    const daysUntilDue = dueDate && today ? dayNumber(dueDate) - dayNumber(today) : undefined;
    const contacted = contactedOrderIds?.has(order.orderId);
    const views: WorklistView[] = ["all"];

    if (order.orderStatus !== "cancelled" && order.orderStatus !== "left_the_studio") {
      if (daysUntilDue != null && daysUntilDue < 0) views.push("overdue");
      if (daysUntilDue != null && daysUntilDue >= 0 && daysUntilDue <= 7) views.push("due-soon");

      const awaitingDeposit =
        !order.paymentStatus ||
        order.paymentStatus === "waiting_first_deposit" ||
        order.paymentStatus === "waiting_second_deposit";
      if (order.orderStatus === "to_choose" || awaitingDeposit) views.push("awaiting");
      if (order.orderStatus === "ready" && !contacted) views.push("ready-to-contact");
    }

    const eligibility = getOrderWorkflowEligibility({
      paymentStatus: order.paymentStatus,
      outstandingPence: outstandingPenceByOrder?.[order.orderId],
      hasFrames: Boolean(order.frameOrder?.length),
      hasPaperweight: Boolean(order.paperWeightOrder?.paperWeightId),
      artworkComplete: order.artworkComplete,
      framingComplete: order.framingComplete,
      paperweightReceived: order.paperWeightOrder?.paperweightReceived,
    });
    const nextAction = getOrderNextAction({
      status: order.orderStatus ?? "draft",
      paymentStatus: order.paymentStatus,
      readyContact: contacted == null ? "unknown" : contacted ? "sent" : "unsent",
      canEmail: Boolean(customer.email?.trim()),
      canText: Boolean(customer.phoneNumber?.trim()),
      ...eligibility,
    });

    return [{ customer, order, dueDate, daysUntilDue, nextAction, views }];
  });
};

export const readWorklistView = (value: string | null): WorklistView =>
  WORKLIST_VIEWS.find((view) => view.id === value)?.id ?? "all";

const searchText = (value: string) =>
  value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("en-GB").trim();

const phoneDigits = (value: string) => value.replace(/\D/g, "");

const nationalPhone = (digits: string) =>
  digits.replace(/^(?:00)?440?(?=\d{10}$)/, "0");

const matchesWorklistSearch = (row: WorklistRow, query: string) => {
  if (!query) return true;

  const orderNumber = String(row.order.orderNo);
  const orderQuery = /^(?:order\s+)?#\s*(\d+)$/.exec(query);
  if (orderQuery) return orderNumber.includes(orderQuery[1]);

  const phone = phoneDigits(row.customer.phoneNumber ?? "");
  const phoneForms = [phone, nationalPhone(phone)];
  if (/^[+\d\s().-]+$/.test(query)) {
    const queryDigits = phoneDigits(query);
    if (queryDigits && phoneForms.some((value) => value.includes(nationalPhone(queryDigits)))) {
      return true;
    }
  }

  const textFields = [
    orderNumber,
    searchText(row.customer.displayName),
    searchText(row.customer.email ?? ""),
    ...phoneForms,
  ];
  return query.split(/\s+/).every((word) => textFields.some((value) => value.includes(word)));
};

export const filterOrderWorklist = (
  rows: readonly WorklistRow[],
  view: WorklistView,
  search: string,
) => {
  const query = searchText(search);
  const prioritizeDeadline = view === "overdue" || view === "due-soon";

  return rows
    .filter((row) => row.views.includes(view) && matchesWorklistSearch(row, query))
    .sort((left, right) => {
      if (prioritizeDeadline && left.daysUntilDue != null && right.daysUntilDue != null) {
        const daysApart = left.daysUntilDue - right.daysUntilDue;
        if (daysApart !== 0) return daysApart;
      }
      return right.order.orderNo - left.order.orderNo;
    });
};

export const getOrderWorklistCounts = (rows: readonly WorklistRow[]) => {
  const counts: Record<WorklistView, number> = {
    all: 0,
    overdue: 0,
    "due-soon": 0,
    awaiting: 0,
    "ready-to-contact": 0,
  };
  for (const row of rows) {
    for (const view of row.views) counts[view] += 1;
  }
  return counts;
};
