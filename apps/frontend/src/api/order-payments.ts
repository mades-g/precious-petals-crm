import { pb } from "@/services/pb/client";
import type {
  OrderPaymentsPaymentTypeOptions,
  OrderPaymentsResponse,
  OrdersPaymentStatusOptions,
} from "@/services/pb/types";

export type CreateOrderPaymentDraft = {
  amount: number;
  paymentType: OrderPaymentsPaymentTypeOptions;
  paidAt?: string;
  notes?: string;
  requiredBy?: string;
  artistHours?: number;
};

type OrderPaymentSnapshot = {
  payments: OrderPaymentsResponse[];
  paymentStatus: OrdersPaymentStatusOptions;
  paidPence: number;
  totalPence: number;
  outstandingPence: number;
};

const paymentPath = (orderId: string) =>
  `/api/orders/${encodeURIComponent(orderId)}/payments`;

export const getOrderPayments = (orderId: string) =>
  pb.send<OrderPaymentSnapshot>(paymentPath(orderId), { method: "GET" });

export const getReadyPaymentBalances = () =>
  pb.send<Record<string, number>>("/api/orders/ready-payment-balances", { method: "GET" });

export const createOrderPayment = (orderId: string, body: CreateOrderPaymentDraft) =>
  pb.send<OrderPaymentsResponse>(paymentPath(orderId), { method: "POST", body });

export const updateOrderPayment = (orderId: string, id: string, body: CreateOrderPaymentDraft) =>
  pb.send<OrderPaymentsResponse>(`${paymentPath(orderId)}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
