import type {
  OrdersOrderStatusOptions,
  OrdersPaymentStatusOptions,
} from "@/services/pb/types";

type OrderNextActionId =
  | "record-payment"
  | "email-recommendation"
  | "follow-up-choices"
  | "confirm-choices"
  | "start-production"
  | "review-production"
  | "mark-ready"
  | "contact-customer"
  | "review-activity"
  | "complete-handover"
  | "edit-customer"
  | "none";

export type OrderNextAction = {
  id: OrderNextActionId;
  label: string;
  description: string;
};

type OrderNextActionInput = {
  status: OrdersOrderStatusOptions;
  paymentStatus?: OrdersPaymentStatusOptions | null;
  confirmationEligible: boolean;
  completionEligible: boolean;
  handoverEligible: boolean;
  readyContact: "sent" | "unsent" | "unknown";
  canEmail: boolean;
  canText: boolean;
};

type OrderWorkflowFacts = {
  paymentStatus?: OrdersPaymentStatusOptions | null;
  outstandingPence?: number;
  hasFrames: boolean;
  hasPaperweight: boolean;
  artworkComplete?: boolean;
  framingComplete?: boolean;
  paperweightReceived?: boolean;
};

type ProductionFacts = Pick<OrderWorkflowFacts,
  "hasFrames" | "hasPaperweight" | "artworkComplete" | "framingComplete" | "paperweightReceived"
>;

export const isOrderProductionComplete = ({
  hasFrames,
  hasPaperweight,
  artworkComplete,
  framingComplete,
  paperweightReceived,
}: ProductionFacts) =>
  (!hasFrames || Boolean(artworkComplete && framingComplete)) &&
  (!hasPaperweight || Boolean(paperweightReceived));

export const getOrderWorkflowEligibility = ({
  paymentStatus,
  outstandingPence,
  ...production
}: OrderWorkflowFacts) => {
  const completionEligible = isOrderProductionComplete(production);
  const confirmationEligible = paymentStatus === "second_deposit_paid" ||
    paymentStatus === "waiting_final_balance" || paymentStatus === "final_balance_paid";
  const handoverEligible = completionEligible &&
    paymentStatus === "final_balance_paid" && outstandingPence === 0;

  return { completionEligible, confirmationEligible, handoverEligible };
};

const firstDeposit: OrderNextAction = {
  id: "record-payment",
  label: "Record first deposit",
  description: "Add the first deposit to the payment ledger.",
};

const confirmationPayment: OrderNextAction = {
  id: "record-payment",
  label: "Review deposits",
  description: "The second deposit or final payment is needed to confirm production.",
};

const reviewProduction: OrderNextAction = {
  id: "review-production",
  label: "Review production checklist",
  description: "Complete the remaining studio checks before handing over the order.",
};

const editContactDetails: OrderNextAction = {
  id: "edit-customer",
  label: "Update contact details",
  description: "Add a customer email address or phone number to continue.",
};

export const getOrderNextAction = ({
  status,
  paymentStatus,
  confirmationEligible,
  completionEligible,
  handoverEligible,
  readyContact,
  canEmail,
  canText,
}: OrderNextActionInput): OrderNextAction => {
  const needsFirstDeposit = !paymentStatus || paymentStatus === "waiting_first_deposit";
  const canContact = canEmail || canText;

  switch (status) {
    case "draft":
      if (needsFirstDeposit) return firstDeposit;
      if (!canEmail) {
        return {
          ...editContactDetails,
          description: "Add a customer email address for the recommendation.",
        };
      }
      return {
        id: "email-recommendation",
        label: "Review recommendation",
        description: "Open the email options to prepare the recommendation for the customer.",
      };

    case "to_choose":
      if (needsFirstDeposit) return firstDeposit;
      if (confirmationEligible) {
        return {
          id: "confirm-choices",
          label: "Confirm choices",
          description: "The payment requirement is met. Move the order to Chosen when the customer has confirmed.",
        };
      }
      if (!canContact) return editContactDetails;
      return {
        id: "follow-up-choices",
        label: "Follow up on choices",
        description: "Check in with the customer about their choices before production.",
      };

    case "chosen":
      if (needsFirstDeposit) return firstDeposit;
      if (!confirmationEligible) return confirmationPayment;
      return {
        id: "start-production",
        label: "Start production",
        description: "Move the confirmed order to In progress when studio work begins.",
      };

    case "in_progress":
      if (needsFirstDeposit) return firstDeposit;
      if (!confirmationEligible) return confirmationPayment;
      if (!completionEligible) return reviewProduction;
      return {
        id: "mark-ready",
        label: "Mark ready",
        description: "The studio checks are complete. Record that the order is ready for the next step.",
      };

    case "ready":
      if (!completionEligible) return reviewProduction;
      if (readyContact === "unknown") {
        return {
          id: "review-activity",
          label: "Review contact history",
          description: "Check the latest saved activity before contacting the customer or recording handover.",
        };
      }
      if (readyContact === "unsent") {
        if (!canContact) return editContactDetails;
        return {
          id: "contact-customer",
          label: "Contact customer",
          description: "Open the message options to let the customer know the order is ready.",
        };
      }
      if (!handoverEligible) {
        return {
          id: "record-payment",
          label: "Review final payment",
          description: "Confirm the final payment and clear the balance before recording handover.",
        };
      }
      return {
        id: "complete-handover",
        label: "Record handover",
        description: "Mark the order as Left the studio once it has been collected or dispatched.",
      };

    case "cancelled":
      return {
        id: "none",
        label: "Order cancelled",
        description: "You can review the order details and its activity below.",
      };

    case "left_the_studio":
      return {
        id: "none",
        label: "Handover recorded",
        description: "The order has left the studio and its activity is available below.",
      };
  }
};
