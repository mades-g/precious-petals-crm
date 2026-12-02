import { skipToken, useQuery } from "@tanstack/react-query";

import { getSmsLogs } from "@/api/get-sms-logs";
import { pb } from "@/services/pb/client";

import type { OrderStatusLog } from "../utils/buildOrderActivity";

export const useOrderSmsLogs = (orderId?: string) =>
  useQuery({
    queryKey: ["sms_logs", orderId],
    queryFn: orderId ? () => getSmsLogs(orderId) : skipToken,
    staleTime: 15_000,
  });

export const useOrderStatusLogs = (orderId?: string) =>
  useQuery({
    queryKey: ["order-status-logs", orderId],
    queryFn: orderId
      ? () =>
          pb.collection("order_status_logs").getFullList<OrderStatusLog>({
            filter: pb.filter("orderId = {:orderId}", { orderId }),
            sort: "-changedAt,-id",
          })
      : skipToken,
  });
