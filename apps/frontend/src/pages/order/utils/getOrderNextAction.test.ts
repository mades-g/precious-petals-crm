import { describe, expect, it } from "vitest";

import { getOrderNextAction } from "./getOrderNextAction";

type ActionInput = Parameters<typeof getOrderNextAction>[0];

const readyForNextStep: ActionInput = {
  status: "draft",
  paymentStatus: "final_balance_paid",
  confirmationEligible: true,
  completionEligible: true,
  handoverEligible: true,
  readyContact: "unsent",
  canEmail: true,
  canText: true,
};

const action = (overrides: Partial<ActionInput>) =>
  getOrderNextAction({ ...readyForNextStep, ...overrides }).id;

describe("staff next action", () => {
  it.each([
    ["draft", "email-recommendation"],
    ["to_choose", "confirm-choices"],
    ["chosen", "start-production"],
    ["in_progress", "mark-ready"],
    ["ready", "contact-customer"],
    ["cancelled", "none"],
    ["left_the_studio", "none"],
  ] as const)("offers one next action for %s", (status, expected) => {
    expect(action({ status })).toBe(expected);
  });

  it("directs staff to the ledger before a required deposit or confirmation", () => {
    expect(action({ paymentStatus: "waiting_first_deposit" })).toBe("record-payment");
    expect(
      action({ status: "chosen", paymentStatus: "first_deposit_paid", confirmationEligible: false }),
    ).toBe("record-payment");
    expect(
      action({ status: "to_choose", paymentStatus: "first_deposit_paid", confirmationEligible: false }),
    ).toBe("follow-up-choices");
  });

  it("routes unfinished production back to the checklist", () => {
    expect(action({ status: "in_progress", completionEligible: false })).toBe("review-production");
    expect(action({ status: "ready", completionEligible: false })).toBe("review-production");
  });

  it("uses known contact history and payment eligibility for handover", () => {
    expect(action({ status: "ready", readyContact: "unknown" })).toBe("review-activity");
    expect(action({ status: "ready", readyContact: "sent", handoverEligible: false })).toBe(
      "record-payment",
    );
    expect(action({ status: "ready", readyContact: "sent" })).toBe("complete-handover");
  });

  it("asks for contact details only when the relevant channel is unavailable", () => {
    expect(action({ status: "draft", canEmail: false })).toBe("edit-customer");
    expect(action({ status: "ready", canEmail: false })).toBe("contact-customer");
    expect(action({ status: "ready", canEmail: false, canText: false })).toBe("edit-customer");
  });
});
