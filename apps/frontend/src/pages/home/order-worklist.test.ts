import type { NormalisedCustomer } from "@/api/get-customers";
import {
  buildOrderWorklist,
  filterOrderWorklist,
  getOrderWorklistCounts,
  readWorklistView,
} from "./order-worklist";

type Order = NonNullable<NormalisedCustomer["orderDetails"]>;
type Status = Order["orderStatus"];
type Payment = Order["paymentStatus"];

const makeCustomer = (
  orderNo: number,
  orderStatus: Status,
  paymentStatus: Payment,
  requiredBy?: string,
  contact: Pick<NormalisedCustomer, "displayName" | "phoneNumber" | "email"> = {
    displayName: "Jamie Example",
    phoneNumber: "07700 900123",
    email: "jamie@example.test",
  },
): NormalisedCustomer => ({
  ...contact,
  customerId: `customer-${orderNo}`,
  colId: "customers",
  howRecommended: "Google",
  title: "",
  firstName: contact.displayName.split(" ")[0],
  surname: contact.displayName.split(" ").slice(1).join(" "),
  orderDetails: {
    colId: "orders",
    orderId: `order-${orderNo}`,
    orderNo,
    orderStatus,
    paymentStatus,
    requiredBy: requiredBy ?? "",
    occasionDate: "2026-11-01",
    notes: "",
    replacementFlowers: false,
    replacementFlowersPrice: 0,
    collection: false,
    collectionPrice: 0,
    delivery: false,
    deliveryPrice: 0,
    recreateButtonhole: false,
    recreateButtonholePrice: 0,
    returnUnusedFlowers: false,
    returnUnusedFlowersPrice: 0,
    artistHours: 1,
    updated: "2026-12-01 09:00:00.000Z" as Order["updated"],
    created: "2026-12-01 09:00:00.000Z" as Order["created"],
    paperWeightOrder: null,
    frameOrder: [],
    billingAddressLine1: "1 Example Road",
    billingAddressLine2: "",
    billingTown: "Example",
    billingCounty: "",
    billingPostcode: "EX1 1EX",
    deliverySameAsBilling: true,
    deliveryAddressLine1: "",
    deliveryAddressLine2: "",
    deliveryTown: "",
    deliveryCounty: "",
    deliveryPostcode: "",
    artworkComplete: false,
    mountCut: false,
    framingComplete: false,
  },
});

const firstDecember = new Date("2026-12-01T11:00:00Z");
const orderNumbers = (rows: ReturnType<typeof filterOrderWorklist>) =>
  rows.map(({ order }) => order.orderNo);

it("sorts UK and ISO deadlines chronologically and includes the seventh day", () => {
  const rows = buildOrderWorklist(
    [
      makeCustomer(2, "in_progress", "second_deposit_paid", "02/12/2026"),
      makeCustomer(3, "ready", "final_balance_paid", "2026-11-30 00:00:00.000Z"),
      makeCustomer(4, "chosen", "second_deposit_paid", "2026-11-20"),
      makeCustomer(5, "chosen", "second_deposit_paid", "08/12/2026"),
      makeCustomer(6, "in_progress", "second_deposit_paid", "2026-12-09"),
      makeCustomer(7, "cancelled", "waiting_first_deposit", "20/11/2026"),
      makeCustomer(8, "left_the_studio", "final_balance_paid", "2026-12-03"),
      makeCustomer(9, "in_progress", "second_deposit_paid", "31/11/2026"),
      makeCustomer(10, "chosen", "second_deposit_paid", "2026-12-01"),
    ],
    {},
    firstDecember,
  );

  expect(orderNumbers(filterOrderWorklist(rows, "overdue", ""))).toEqual([4, 3]);
  expect(orderNumbers(filterOrderWorklist(rows, "due-soon", ""))).toEqual([10, 2, 5]);
  expect(rows.find(({ order }) => order.orderNo === 9)?.dueDate).toBeUndefined();
  expect(getOrderWorklistCounts(rows)).toEqual({
    all: 9,
    overdue: 2,
    "due-soon": 3,
    awaiting: 0,
    "ready-to-contact": 1,
  });
});

it("uses the studio's London date at midnight and crosses clock changes by calendar day", () => {
  const rows = buildOrderWorklist(
    [makeCustomer(1, "chosen", "second_deposit_paid", "2026-03-29")],
    {},
    new Date("2026-03-29T23:30:00Z"),
  );

  expect(rows[0].daysUntilDue).toBe(-1);
  expect(rows[0].views).toContain("overdue");
});

it("lists awaiting choices or deposits and excludes successful ready notices", () => {
  const rows = buildOrderWorklist(
    [
      makeCustomer(1, "draft", "waiting_first_deposit"),
      makeCustomer(2, "to_choose", "first_deposit_paid"),
      makeCustomer(3, "chosen", "waiting_second_deposit"),
      makeCustomer(4, "draft", "first_deposit_paid"),
      makeCustomer(5, "in_progress", "waiting_final_balance"),
      makeCustomer(6, "ready", "final_balance_paid"),
      makeCustomer(7, "ready", "final_balance_paid"),
      makeCustomer(8, "left_the_studio", "waiting_first_deposit"),
    ],
    { contactedOrderIds: new Set(["order-6"]), outstandingPenceByOrder: { "order-6": 0 } },
    firstDecember,
  );

  expect(orderNumbers(filterOrderWorklist(rows, "awaiting", ""))).toEqual([3, 2, 1]);
  expect(orderNumbers(filterOrderWorklist(rows, "ready-to-contact", ""))).toEqual([7]);
  expect(rows.find(({ order }) => order.orderNo === 6)?.nextAction.label).toBe("Record handover");
  expect(rows.find(({ order }) => order.orderNo === 7)?.nextAction.label).toBe("Contact customer");
});

it("uses the saved payment milestone and outstanding balance for its next action", () => {
  const rows = buildOrderWorklist(
    [
      makeCustomer(1, "to_choose", "second_deposit_paid"),
      makeCustomer(2, "ready", "final_balance_paid"),
      makeCustomer(3, "ready", "final_balance_paid"),
    ],
    { contactedOrderIds: new Set(["order-2", "order-3"]), outstandingPenceByOrder: { "order-2": 2501 } },
  );

  expect(rows.map(({ nextAction }) => nextAction.label)).toEqual([
    "Confirm choices", "Review final payment", "Review final payment",
  ]);
});

it("matches order number, tokenized customer names, case-insensitive email and formatted phone", () => {
  const lina = makeCustomer(1024, "ready", "final_balance_paid", undefined, {
    displayName: "Ms Lina Müller",
    phoneNumber: "+44 (0)7700 900100",
    email: "lina.muller@example.test",
  });
  const sam = makeCustomer(1022, "in_progress", "second_deposit_paid", undefined, {
    displayName: "Sam Example",
    phoneNumber: "07700 900102",
    email: "sam@example.test",
  });
  const rows = buildOrderWorklist([lina, sam], {}, firstDecember);

  for (const search of ["#1024", "order #1024", "MULLER LiNa", "LINA.MULLER@EXAMPLE.TEST", "07700 900100"]) {
    expect(orderNumbers(filterOrderWorklist(rows, "all", search))).toEqual([1024]);
  }
  expect(orderNumbers(filterOrderWorklist(rows, "all", "+44 (7700) 900102"))).toEqual([1022]);
  expect(orderNumbers(filterOrderWorklist(rows, "ready-to-contact", "Sam"))).toEqual([]);
});

it("omits unlinked customers and falls back to the all-orders view for unknown keys", () => {
  const unlinked = { ...makeCustomer(1, "draft", "waiting_first_deposit"), orderDetails: null };
  expect(buildOrderWorklist([unlinked])).toEqual([]);
  expect(readWorklistView(null)).toBe("all");
  expect(readWorklistView("unknown")).toBe("all");
  expect(readWorklistView("due-soon")).toBe("due-soon");
});
