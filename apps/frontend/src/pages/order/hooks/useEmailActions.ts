import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { READY_CONTACT_QUERY_KEY } from "@/api/get-ready-contacted-orders";
import { pb } from "@/services/pb/client";
import { COLLECTIONS } from "@/services/pb/constants";
import {
  postEmailInvoice,
  postEmailRecommendation,
} from "@/services/pb/customRoutes";
import { buildEmailPayload } from "../utils/buildEmailPayload";
import type {
  EmailActionConfig,
  EmailActionStatus,
  OrderDetails,
  OrderExtrasDraft,
  OrderFrame,
  OrderStatusDraft,
  OrderPaperweight,
  Totals,
} from "../types";
import type { NormalisedCustomer } from "@/api/get-customers";

export type UseEmailActionsInput = {
  customer: NormalisedCustomer | null | undefined;
  order: OrderDetails | null | undefined;
  currentOrderStatus: OrderStatusDraft;
  frames: OrderFrame[];
  paperweight: OrderPaperweight;
  extras: OrderExtrasDraft;
  totals: Totals;
};

const getErrorMessage = (err: unknown) => {
  if (err instanceof Error) return err.message;
  return "Failed to send email";
};

export const useEmailActions = ({
  customer,
  order,
  currentOrderStatus,
  frames,
  paperweight,
  extras,
  totals,
}: UseEmailActionsInput) => {
  const [status, setStatus] = useState<EmailActionStatus | null>(null);
  const queryClient = useQueryClient();

  const canSendEmails = !!pb.authStore.token && typeof pb.baseUrl === "string";

  const sendEmail = async (action: EmailActionConfig, eventNote?: string) => {
    if (!canSendEmails) {
      setStatus({
        actionKey: action.key,
        state: "error",
        message: "You must be logged in to send emails.",
      });
      return;
    }

    setStatus({ actionKey: action.key, state: "sending" });

    const emailContext = {
      emailType: action.emailType,
      eventType: action.eventType,
      templateKey: action.templateKey,
      eventNote,
    };

    try {
      if (action.endpoint === "invoice") {
        if (!order?.orderId) throw new Error("Missing order ID.");
        await postEmailInvoice({ orderId: order.orderId, emailContext });
      } else {
        const payload = buildEmailPayload({
          customer,
          order,
          frames,
          paperweight,
          extras,
          totals,
          emailContext: {
            ...emailContext,
            orderId: order?.orderId,
            customerId: customer?.customerId,
            frameItemId: frames.length === 1 ? frames[0]?.frameId : undefined,
            paperweightItemId: paperweight?.paperWeightId ?? undefined,
          },
        });

        if (action.endpoint === "recommendation") {
          await postEmailRecommendation(payload);
        } else {
          await pb.send("/api/email/delivery-collect", {
            method: "POST",
            body: payload,
          });
        }
      }

      if (
        action.endpoint === "recommendation" &&
        order?.orderId &&
        currentOrderStatus === "draft"
      ) {
        await pb.collection(COLLECTIONS.ORDERS).update(order.orderId, {
          orderStatus: "to_choose",
        });
      }

      queryClient.invalidateQueries({ queryKey: ["customers"] });
      if (action.endpoint === "delivery_collect") {
        queryClient.invalidateQueries({ queryKey: READY_CONTACT_QUERY_KEY });
      }
      if (order?.orderId) {
        queryClient.invalidateQueries({ queryKey: ["customer", order.orderId] });
      }

      setStatus({
        actionKey: action.key,
        state: "success",
        message: `${action.label} sent`,
      });
    } catch (err) {
      setStatus({
        actionKey: action.key,
        state: "error",
        message: getErrorMessage(err),
      });
    } finally {
      if (order?.orderId) {
        void queryClient.invalidateQueries({ queryKey: ["email_logs", order.orderId] });
        if (action.endpoint === "recommendation") {
          void queryClient.invalidateQueries({ queryKey: ["order-status-logs", order.orderId] });
        }
      }
    }
  };

  return {
    canSendEmails,
    sendEmail,
    emailStatus: status,
  };
};
