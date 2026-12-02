import { pb } from "@/services/pb/client";
import { COLLECTIONS } from "@/services/pb/constants";

export const READY_CONTACT_QUERY_KEY = ["orders", "ready-contacted"] as const;

type ContactLog = {
  orderId: string;
};

type EmailContactLog = ContactLog & {
  meta?: { recipientOverride?: boolean } | null;
};

const readyOrderFilter =
  'status = "sent" && orderId.orderStatus = "ready" && orderId.isDeleted = false';

export const getReadyContactedOrderIds = async () => {
  const [sms, email] = await Promise.all([
    pb.collection(COLLECTIONS.SMS_LOGS).getFullList<ContactLog>({
      filter: `${readyOrderFilter} && type = "order_ready"`,
      fields: "orderId",
    }),
    pb.collection("email_logs").getFullList<EmailContactLog>({
      filter: `${readyOrderFilter} && (emailType = "delivery_collect" || eventType = "delivery_collect")`,
      fields: "orderId,meta",
    }),
  ]);

  const customerEmails = email.filter(({ meta }) => !meta?.recipientOverride);
  return [...new Set([...sms, ...customerEmails].map(({ orderId }) => orderId))];
};
