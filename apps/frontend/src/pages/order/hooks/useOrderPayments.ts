import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createOrderPayment,
  getOrderPayments,
  updateOrderPayment,
  type CreateOrderPaymentDraft,
} from "@/api/order-payments";

export const useOrderPayments = (orderId?: string) =>
  useQuery({
    queryKey: ["order-payments", orderId],
    queryFn: orderId ? () => getOrderPayments(orderId) : skipToken,
  });

export const useOrderPaymentsMutations = (orderId?: string) => {
  const queryClient = useQueryClient();

  const invalidate = () => {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["order-payments", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["order-status-logs", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["customer", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["customers"] }),
    ]);
  };

  const { mutateAsync: addPayment, isPending: isSavingPayment } = useMutation({
    mutationFn: (draft: CreateOrderPaymentDraft) => {
      if (!orderId) throw new Error("Missing order ID");
      return createOrderPayment(orderId, draft);
    },
    onSettled: invalidate,
  });

  const { mutateAsync: updatePayment, isPending: isUpdatingPayment } = useMutation({
    mutationFn: ({ id, data }: { id: string; data: CreateOrderPaymentDraft }) => {
      if (!orderId) throw new Error("Missing order ID");
      return updateOrderPayment(orderId, id, data);
    },
    onSettled: invalidate,
  });

  return { addPayment, updatePayment, isSavingPayment, isUpdatingPayment };
};
