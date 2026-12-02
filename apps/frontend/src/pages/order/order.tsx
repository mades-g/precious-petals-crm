import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightIcon } from "@radix-ui/react-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router";

import { READY_CONTACT_QUERY_KEY } from "@/api/get-ready-contacted-orders";
import { updateBouquet } from "@/api/update-bouquet";
import { useAuth } from "@/auth/hooks/use-auth";
import { pb } from "@/services/pb/client";
import {
  CLEARVIEW_GLASS_TYPE,
  COLLECTIONS,
  DEFAULT_FRAME_GLASS_TYPE,
} from "@/services/pb/constants";
import type {
  OrdersOrderStatusOptions,
  Update,
} from "@/services/pb/types";
import { buildCustomerFormDefaults } from "@/pages/home/components/create-new-order-modal/create-new-order-modal.utils";
import CreateNewOrderModal, {
  type FormStage,
} from "@/pages/home/components/create-new-order-modal/create-new-order-modal";
import type { ModalMode } from "@/pages/home/home";

import OrderHeader from "./components/OrderHeader";
import OrderActionsBar from "./components/OrderActionsBar";
import OrderActivityTimeline from "./components/OrderActivityTimeline";
import OrderItems from "./components/OrderItems";
import OrderExtrasAccordion from "./components/OrderExtrasAccordion";
import OrderPaymentsCard from "./components/OrderPaymentsCard";
import OrderProductionChecklist from "./components/OrderProductionChecklist";
import EmailActionsDrawer from "./components/EmailActionsDrawer";
import SmsLogDrawer from "./components/SmsLogDrawer";
import SendSmsDialog from "./components/SendSmsDialog";
import { useOrderQuery } from "./hooks/useOrderQuery";
import { useOrderExtrasMutations } from "./hooks/useOrderExtrasMutations";
import { useOrderCompletionMutations } from "./hooks/useOrderCompletionMutations";
import { usePaperweightMutations } from "./hooks/usePaperweightMutations";
import { useOrderDeleteMutation } from "./hooks/useOrderDeleteMutation";
import {
  useOrderPayments,
  useOrderPaymentsMutations,
} from "./hooks/useOrderPayments";
import { useEmailActions } from "./hooks/useEmailActions";
import { useEmailLogsQuery } from "./hooks/useEmailLogsQuery";
import { useOrderSmsLogs } from "./hooks/useOrderActivity";
import { useOrderActionAttention } from "./hooks/useOrderActionAttention";
import { formatCurrency, formatDate } from "@/utils";
import {
  canManuallyUpdateOrderStatus,
  getCompletionDrivenOrderStatus,
} from "@/utils/orderStatus";
import { buildLineItems } from "./utils/buildLineItems";
import { buildTotals } from "./utils/buildTotals";
import { buildExtrasSummary } from "./utils/buildExtrasSummary";
import { deriveRecommendationReminderSummary } from "./utils/deriveRecommendationReminderSummary";
import {
  getOrderNextAction,
  getOrderWorkflowEligibility,
  isOrderProductionComplete,
  type OrderNextAction,
} from "./utils/getOrderNextAction";
import {
  EMAIL_ACTIONS,
  type FrameGlassDraft,
  type OrderDetails,
  type OrderExtrasDraft,
  type OrderFrame,
} from "./types";
import { sendSms, type SmsType } from "@/api/send-sms";
import type { FrameExtras } from "@/api/types";

import styles from "./order-detail.module.css";

const nextActionSections: Partial<Record<OrderNextAction["id"], string>> = {
  "record-payment": "order-payments",
  "review-production": "order-production",
  "review-activity": "order-activity",
};

type ActionDialog = "email" | "sms" | "customer";

const defaultExtrasDraft: OrderExtrasDraft = {
  replacementFlowers: false,
  replacementFlowersPrice: null,
  collection: false,
  collectionPrice: null,
  delivery: false,
  deliveryPrice: null,
  recreateButtonhole: false,
  recreateButtonholePrice: null,
  returnUnusedFlowers: false,
  returnUnusedFlowersPrice: null,
  notes: "",
};

const normalizeLoadedPrice = (value?: number | null) =>
  value == null ? null : value;

const buildFrameGlassDrafts = (frames: OrderFrame[]): FrameGlassDraft[] =>
  frames.map((frame, index) => ({
    frameId: frame.frameId ?? `frame-${index}`,
    label: `Bouquet #${index + 1}`,
    clearviewEnabled: frame.glassType === CLEARVIEW_GLASS_TYPE,
    price: frame.extras?.glassPrice ?? null,
  }));

const buildOrderExtrasDraftFromOrder = (
  order?: OrderDetails | null,
): OrderExtrasDraft => {
  if (!order) return defaultExtrasDraft;

  const replacementFlowersEnabled = Boolean(order.replacementFlowers);
  const collectionEnabled = Boolean(order.collection);
  const deliveryEnabled = Boolean(order.delivery);
  const recreateButtonholeEnabled = Boolean(order.recreateButtonhole);
  const returnUnusedFlowersEnabled = Boolean(order.returnUnusedFlowers);

  return {
    replacementFlowers: replacementFlowersEnabled,
    replacementFlowersPrice: replacementFlowersEnabled
      ? normalizeLoadedPrice(order.replacementFlowersPrice)
      : null,
    collection: collectionEnabled,
    collectionPrice:
      collectionEnabled ? normalizeLoadedPrice(order.collectionPrice) : null,
    delivery: deliveryEnabled,
    deliveryPrice:
      deliveryEnabled ? normalizeLoadedPrice(order.deliveryPrice) : null,
    recreateButtonhole: recreateButtonholeEnabled,
    recreateButtonholePrice:
      recreateButtonholeEnabled
        ? normalizeLoadedPrice(order.recreateButtonholePrice)
        : null,
    returnUnusedFlowers: returnUnusedFlowersEnabled,
    returnUnusedFlowersPrice: returnUnusedFlowersEnabled
      ? normalizeLoadedPrice(order.returnUnusedFlowersPrice)
      : null,
    notes: order.notes ?? "",
  };
};

const normalizeOrderExtrasDraftForComparison = (draft: OrderExtrasDraft) => ({
  replacementFlowers: draft.replacementFlowers,
  replacementFlowersPrice: draft.replacementFlowersPrice,
  collection: draft.collection,
  collectionPrice: draft.collectionPrice,
  delivery: draft.delivery,
  deliveryPrice: draft.deliveryPrice,
  recreateButtonhole: draft.recreateButtonhole,
  recreateButtonholePrice: draft.recreateButtonholePrice,
  returnUnusedFlowers: draft.returnUnusedFlowers,
  returnUnusedFlowersPrice: draft.returnUnusedFlowersPrice,
  notes: draft.notes,
});

const normalizeFrameGlassDraftsForComparison = (drafts: FrameGlassDraft[]) =>
  [...drafts]
    .map(({ frameId, clearviewEnabled, price }) => ({
      frameId,
      clearviewEnabled,
      price,
    }))
    .sort((left, right) => left.frameId.localeCompare(right.frameId));

const hasOrderExtrasData = (
  draft: OrderExtrasDraft,
  glassDrafts: FrameGlassDraft[],
) =>
  draft.replacementFlowers ||
  draft.collection ||
  draft.delivery ||
  draft.recreateButtonhole ||
  draft.returnUnusedFlowers ||
  draft.notes.trim() !== "" ||
  glassDrafts.some((item) => item.clearviewEnabled || item.price != null);

const OrderPage = () => {
  const navigate = useNavigate();
  const { state, hash, key } = useLocation();
  const worklistSearch = typeof state?.worklistSearch === "string" ? state.worklistSearch : undefined;
  const worklistQuery = typeof state?.worklistQuery === "string" ? state.worklistQuery : "";
  const ordersHref = worklistSearch ? `/?${worklistSearch}` : "/";
  const page = useRef<HTMLElement>(null);
  const actionLinkVisit = useRef<string | null>(null);
  const nextActionButton = useRef<HTMLButtonElement>(null);
  const actionDialog = useRef<{ kind: ActionDialog; trigger: HTMLButtonElement } | null>(null);
  const { highlightTarget, revealTarget } = useOrderActionAttention();
  const revealSection = useCallback((id: string, control?: HTMLElement | null) => {
    const section = page.current?.querySelector<HTMLElement>(`#${id}`);
    if (section) revealTarget(section, control);
  }, [revealTarget]);
  const { orderId } = useParams<{ orderId: string }>();
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const {
    data: customer,
    isLoading: isLoadingCustomer,
    isError: isCustomerError,
  } = useOrderQuery(orderId);

  const order = customer?.orderDetails;
  const frames = useMemo(() => order?.frameOrder ?? [], [order?.frameOrder]);
  const paperweight = order?.paperWeightOrder ?? null;

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editorOpener, setEditorOpener] = useState<HTMLElement | null>(null);
  const [currentFormStage, setCurrentFormStage] =
    useState<FormStage>("bouquet_data");
  const [selectedBouquetId, setSelectedBouquetId] = useState<string | null>(
    null,
  );
  const [isEmailDrawerOpen, setIsEmailDrawerOpen] = useState(false);
  const [isSmsOpen, setIsSmsOpen] = useState(false);
  const [smsTemplate, setSmsTemplate] = useState<SmsType>();
  const [smsLogsOpen, setSmsLogsOpen] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [productionError, setProductionError] = useState<string | null>(null);

  const [orderStatusDraft, setOrderStatusDraft] =
    useState<OrdersOrderStatusOptions>("draft");
  const [paperweightReceivedDraft, setPaperweightReceivedDraft] =
    useState(false);
  const [artworkCompleteDraft, setArtworkCompleteDraft] = useState(false);
  const [mountCutDraft, setMountCutDraft] = useState(false);
  const [framingCompleteDraft, setFramingCompleteDraft] = useState(false);
  const [orderExtrasDraft, setOrderExtrasDraft] =
    useState<OrderExtrasDraft>(defaultExtrasDraft);
  const [frameGlassDrafts, setFrameGlassDrafts] = useState<FrameGlassDraft[]>(
    [],
  );
  const [orderExtrasError, setOrderExtrasError] = useState<string | null>(null);
  const [isSavingFrameGlassDrafts, setIsSavingFrameGlassDrafts] =
    useState(false);

  const modalMode: ModalMode = "edit";
  const currentCustomerForm = useMemo(() => {
    if (!customer) return null;
    return buildCustomerFormDefaults(customer);
  }, [customer]);
  const initialOrderExtrasDraft = useMemo(
    () => buildOrderExtrasDraftFromOrder(order),
    [order],
  );
  const initialFrameGlassDrafts = useMemo(
    () => buildFrameGlassDrafts(order?.frameOrder ?? []),
    [order],
  );

  useEffect(() => {
    if (!order) return;

    setOrderStatusDraft(order.orderStatus ?? "draft");
    setPaperweightReceivedDraft(
      Boolean(order.paperWeightOrder?.paperweightReceived),
    );
    setArtworkCompleteDraft(Boolean(order.artworkComplete));
    setMountCutDraft(Boolean(order.mountCut));
    setFramingCompleteDraft(Boolean(order.framingComplete));
    setOrderExtrasDraft(initialOrderExtrasDraft);
    setFrameGlassDrafts(initialFrameGlassDrafts);
    setOrderExtrasError(null);
  }, [order, initialFrameGlassDrafts, initialOrderExtrasDraft]);

  const framesForDisplay = useMemo(
    () =>
      frames.map((frame, index) => {
        const draftId = frame.frameId ?? `frame-${index}`;
        const draft = frameGlassDrafts.find((item) => item.frameId === draftId);

        if (!draft) return frame;

        const nextExtras: FrameExtras = {
          measuredWidthIn: frame.extras?.measuredWidthIn ?? null,
          measuredHeightIn: frame.extras?.measuredHeightIn ?? null,
          recommendedSizeWidthIn: frame.extras?.recommendedSizeWidthIn ?? null,
          recommendedSizeHeightIn: frame.extras?.recommendedSizeHeightIn ?? null,
          framePrice: frame.extras?.framePrice ?? null,
          mountPrice: frame.extras?.mountPrice ?? null,
          glassPrice: draft.clearviewEnabled ? draft.price : null,
          glassEngravingPrice: frame.extras?.glassEngravingPrice ?? null,
        };

        return {
          ...frame,
          glassType: draft.clearviewEnabled
            ? CLEARVIEW_GLASS_TYPE
            : DEFAULT_FRAME_GLASS_TYPE,
          extras: nextExtras,
        };
      }),
    [frameGlassDrafts, frames],
  );

  const lineItems = useMemo(
    () => buildLineItems(framesForDisplay, paperweight),
    [framesForDisplay, paperweight],
  );
  const totals = useMemo(
    () => buildTotals(lineItems, orderExtrasDraft),
    [lineItems, orderExtrasDraft],
  );
  const orderExtrasSummary = useMemo(
    () => buildExtrasSummary(orderExtrasDraft, frameGlassDrafts),
    [frameGlassDrafts, orderExtrasDraft],
  );
  const hasOrderExtrasChanges = useMemo(() => {
    const currentExtras = JSON.stringify(
      normalizeOrderExtrasDraftForComparison(orderExtrasDraft),
    );
    const initialExtras = JSON.stringify(
      normalizeOrderExtrasDraftForComparison(initialOrderExtrasDraft),
    );
    const currentGlass = JSON.stringify(
      normalizeFrameGlassDraftsForComparison(frameGlassDrafts),
    );
    const initialGlass = JSON.stringify(
      normalizeFrameGlassDraftsForComparison(initialFrameGlassDrafts),
    );

    return currentExtras !== initialExtras || currentGlass !== initialGlass;
  }, [
    frameGlassDrafts,
    initialFrameGlassDrafts,
    initialOrderExtrasDraft,
    orderExtrasDraft,
  ]);
  const hasCurrentOrderExtrasData = useMemo(
    () => hasOrderExtrasData(orderExtrasDraft, frameGlassDrafts),
    [frameGlassDrafts, orderExtrasDraft],
  );
  const hasInitialOrderExtrasData = useMemo(
    () => hasOrderExtrasData(initialOrderExtrasDraft, initialFrameGlassDrafts),
    [initialFrameGlassDrafts, initialOrderExtrasDraft],
  );
  const isOrderExtrasSaveDisabled =
    !hasOrderExtrasChanges ||
    (!hasCurrentOrderExtrasData && !hasInitialOrderExtrasData);

  const { deleteOrder, isDeleting } = useOrderDeleteMutation(order?.orderId);
  const { saveExtras, isSavingExtras } = useOrderExtrasMutations(
    order?.orderId,
  );
  const { updateOrderCompletion, isSavingCompletion } =
    useOrderCompletionMutations(order?.orderId);
  const { updatePaperweight, isSavingPaperweight } = usePaperweightMutations(
    order?.orderId,
  );
  const {
    data: paymentSnapshot,
    isLoading: isLoadingPayments,
    isError: isPaymentsError,
    refetch: refetchPayments,
  } = useOrderPayments(order?.orderId);
  const { addPayment, updatePayment, isSavingPayment, isUpdatingPayment } =
    useOrderPaymentsMutations(order?.orderId);

  const paymentStatus =
    paymentSnapshot?.paymentStatus ?? order?.paymentStatus ?? "waiting_first_deposit";
  const totalPaid = (paymentSnapshot?.paidPence ?? 0) / 100;
  const outstandingBalance = paymentSnapshot
    ? paymentSnapshot.outstandingPence / 100
    : undefined;
  const invoiceTotals = useMemo(
    () => ({
      ...totals,
      paidTotal: totalPaid,
      balanceDue: Math.max(0, totals.grandTotal - totalPaid),
    }),
    [totals, totalPaid],
  );
  const isCancelled = orderStatusDraft === "cancelled";
  const canDeleteOrder = isAdmin && orderStatusDraft === "cancelled";

  const { mutateAsync: updateStatus, isPending: isUpdatingStatus } =
    useMutation({
      mutationFn: async (nextStatus: OrdersOrderStatusOptions) => {
        if (!order?.orderId) {
          throw new Error("Missing order ID");
        }
        const payload: Update<"orders"> = {
          orderStatus: nextStatus,
        };
        return pb.collection(COLLECTIONS.ORDERS).update(order.orderId, payload);
      },
      onMutate: () => setStatusError(null),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ["customers"] });
        void queryClient.invalidateQueries({ queryKey: READY_CONTACT_QUERY_KEY });
        void queryClient.invalidateQueries({ queryKey: ["customer", order?.orderId] });
        void queryClient.invalidateQueries({ queryKey: ["order-status-logs", order?.orderId] });
      },
      onError: () => setStatusError("Couldn’t update the order status. Try again."),
    });

  const handleUpdateStatus = useCallback(
    async (nextStatus: OrdersOrderStatusOptions) => {
      await updateStatus(nextStatus);
      setOrderStatusDraft(nextStatus);
    },
    [updateStatus],
  );

  const syncCompletionDrivenStatus = async (nextValues: {
    artworkComplete?: boolean;
    framingComplete?: boolean;
    paperweightReceived?: boolean;
  }) => {
    const nextCompletionEligible = isOrderProductionComplete({
      hasFrames,
      hasPaperweight,
      artworkComplete: nextValues.artworkComplete ?? artworkCompleteDraft,
      framingComplete: nextValues.framingComplete ?? framingCompleteDraft,
      paperweightReceived: nextValues.paperweightReceived ?? paperweightReceivedDraft,
    });
    const nextStatus = getCompletionDrivenOrderStatus(
      orderStatusDraft,
      nextCompletionEligible,
      chosenEligible,
    );

    if (nextStatus && nextStatus !== orderStatusDraft) {
      await handleUpdateStatus(nextStatus);
    }
  };

  const hasPaperweight = Boolean(paperweight?.paperWeightId);
  const hasFrames = frames.length > 0;
  const {
    completionEligible,
    confirmationEligible: chosenEligible,
    handoverEligible: leftStudioEligible,
  } = getOrderWorkflowEligibility({
    paymentStatus,
    outstandingPence: paymentSnapshot?.outstandingPence,
    hasFrames,
    hasPaperweight,
    artworkComplete: artworkCompleteDraft,
    framingComplete: framingCompleteDraft,
    paperweightReceived: paperweightReceivedDraft,
  });
  const canSendInvoice = chosenEligible;

  const isOrderStatusDisabled = (status: OrdersOrderStatusOptions) => {
    if (!canManuallyUpdateOrderStatus(orderStatusDraft, status)) return true;
    if (status === "chosen") return !chosenEligible;
    if (status === "in_progress") return !chosenEligible;
    if (status === "ready") return !completionEligible;
    if (status === "left_the_studio") {
      return !leftStudioEligible;
    }
    return false;
  };

  const { canSendEmails, sendEmail, emailStatus } = useEmailActions({
    customer,
    order,
    currentOrderStatus: orderStatusDraft,
    frames: framesForDisplay,
    paperweight,
    extras: orderExtrasDraft,
    totals: invoiceTotals,
  });
  const canSendOrderEmails = canSendEmails && orderStatusDraft !== "cancelled";

  const {
    data: emailLogs,
    isLoading: isLoadingLogs,
    isError: isLogsError,
    refetch: refetchEmailLogs,
  } = useEmailLogsQuery(order?.orderId);
  const smsLogs = useOrderSmsLogs(order?.orderId);
  const readyNoticeSent = Boolean(
    emailLogs?.some((log) => log.status === "sent" && !log.meta?.recipientOverride &&
      (log.emailType === "delivery_collect" || log.eventType === "delivery_collect")) ||
    smsLogs.data?.some((log) => log.status === "sent" && log.type === "order_ready"),
  );
  const readyContact = readyNoticeSent ? "sent" :
    emailLogs && smsLogs.data && !isLogsError && !smsLogs.isError ? "unsent" : "unknown";
  const canEmailCustomer = Boolean(customer?.email?.trim()) && canSendOrderEmails;
  const canTextCustomer = Boolean(customer?.phoneNumber?.trim());
  const nextAction = getOrderNextAction({
    status: orderStatusDraft,
    paymentStatus,
    confirmationEligible: chosenEligible,
    completionEligible,
    handoverEligible: leftStudioEligible,
    readyContact,
    canEmail: canEmailCustomer,
    canText: canTextCustomer,
  });
  const actionLinkLoaded = order && !isCustomerError && !isLoadingPayments &&
    orderStatusDraft === (order.orderStatus ?? "draft") &&
    !(orderStatusDraft === "ready" && (isLoadingLogs || smsLogs.isLoading));
  const linkedActionSection = nextActionSections[nextAction.id];
  useEffect(() => {
    if (hash !== "#order-next" || !actionLinkLoaded || actionLinkVisit.current === key) return;

    const frame = requestAnimationFrame(() => {
      actionLinkVisit.current = key;
      const active = document.activeElement;
      if (active && active !== document.body && !active.matches("main, #staff-content")) return;

      if (linkedActionSection) {
        revealSection(linkedActionSection);
      } else {
        revealSection("order-next", nextActionButton.current);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [actionLinkLoaded, hash, key, linkedActionSection, revealSection]);
  const recommendationReminderSummary = useMemo(
    () =>
      deriveRecommendationReminderSummary({
        logs: emailLogs ?? [],
        orderStatus: orderStatusDraft,
        paymentStatus,
        hasBouquetData: hasFrames,
        hasCustomerEmail: Boolean(customer?.email?.trim()),
      }),
    [
      customer?.email,
      emailLogs,
      hasFrames,
      orderStatusDraft,
      paymentStatus,
    ],
  );

  const handleSaveExtras = async () => {
    if (!order?.orderId) return;

    const replacementFlowersEnabled = orderExtrasDraft.replacementFlowers;
    const collectionEnabled = orderExtrasDraft.collection;
    const deliveryEnabled = orderExtrasDraft.delivery;
    const recreateButtonholeEnabled = orderExtrasDraft.recreateButtonhole;
    const returnUnusedFlowersEnabled = orderExtrasDraft.returnUnusedFlowers;

    const invalidGlassDraft = frameGlassDrafts.find(
      (draft) => draft.clearviewEnabled && draft.price == null,
    );
    if (invalidGlassDraft) {
      setOrderExtrasError(
        `${invalidGlassDraft.label}: enter a price for Clearview UV glass before saving.`,
      );
      return;
    }

    setOrderExtrasError(null);
    setIsSavingFrameGlassDrafts(true);

    const payload: Update<"orders"> = {
      notes: orderExtrasDraft.notes ?? "",
      replacementFlowers: replacementFlowersEnabled,
      replacementFlowersPrice: replacementFlowersEnabled
        ? (orderExtrasDraft.replacementFlowersPrice ?? 0)
        : 0,
      collection: collectionEnabled,
      collectionPrice: collectionEnabled
        ? (orderExtrasDraft.collectionPrice ?? 0)
        : 0,
      delivery: deliveryEnabled,
      deliveryPrice: deliveryEnabled ? (orderExtrasDraft.deliveryPrice ?? 0) : 0,
      recreateButtonhole: recreateButtonholeEnabled,
      recreateButtonholePrice: recreateButtonholeEnabled
        ? (orderExtrasDraft.recreateButtonholePrice ?? 0)
        : 0,
      returnUnusedFlowers: returnUnusedFlowersEnabled,
      returnUnusedFlowersPrice: returnUnusedFlowersEnabled
        ? (orderExtrasDraft.returnUnusedFlowersPrice ?? 0)
        : 0,
    };

    try {
      const frameUpdates = frames.flatMap((frame, index) => {
        const frameId = frame.frameId;
        const draft = frameGlassDrafts.find(
          (item) => item.frameId === (frame.frameId ?? `frame-${index}`),
        );

        if (!frameId || !draft) return [];

        const currentGlassType = frame.glassType ?? DEFAULT_FRAME_GLASS_TYPE;
        const nextGlassType = draft.clearviewEnabled
          ? CLEARVIEW_GLASS_TYPE
          : DEFAULT_FRAME_GLASS_TYPE;
        const currentGlassPrice = frame.extras?.glassPrice ?? null;
        const nextGlassPrice = draft.clearviewEnabled ? draft.price : null;

        if (
          currentGlassType === nextGlassType &&
          currentGlassPrice === nextGlassPrice
        ) {
          return [];
        }

        const extras: FrameExtras = {
          measuredWidthIn: frame.extras?.measuredWidthIn ?? null,
          measuredHeightIn: frame.extras?.measuredHeightIn ?? null,
          recommendedSizeWidthIn: frame.extras?.recommendedSizeWidthIn ?? null,
          recommendedSizeHeightIn: frame.extras?.recommendedSizeHeightIn ?? null,
          framePrice: frame.extras?.framePrice ?? null,
          mountPrice: frame.extras?.mountPrice ?? null,
          glassPrice: nextGlassPrice,
          glassEngravingPrice: frame.extras?.glassEngravingPrice ?? null,
        };

        return [
          updateBouquet({
            frameId,
            glassType: nextGlassType,
            extras,
          }),
        ];
      });

      if (frameUpdates.length > 0) {
        await Promise.all(frameUpdates);
      }

      await saveExtras(payload);
    } catch (error) {
      setOrderExtrasError(
        error instanceof Error ? error.message : "Failed to save order extras.",
      );
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["order-payments", order.orderId] });
      setIsSavingFrameGlassDrafts(false);
    }
  };

  const handleUpdateExtrasField = (
    key: keyof OrderExtrasDraft,
    value: OrderExtrasDraft[keyof OrderExtrasDraft],
  ) => {
    setOrderExtrasError(null);
    setOrderExtrasDraft((prev) => {
      const priceKeyByToggle: Partial<
        Record<
          keyof OrderExtrasDraft,
          | "replacementFlowersPrice"
          | "collectionPrice"
          | "deliveryPrice"
          | "recreateButtonholePrice"
          | "returnUnusedFlowersPrice"
        >
      > = {
        replacementFlowers: "replacementFlowersPrice",
        collection: "collectionPrice",
        delivery: "deliveryPrice",
        recreateButtonhole: "recreateButtonholePrice",
        returnUnusedFlowers: "returnUnusedFlowersPrice",
      };
      const priceKey = priceKeyByToggle[key];

      if (priceKey && value === false) {
        return {
          ...prev,
          [key]: false,
          [priceKey]: null,
        };
      }

      return { ...prev, [key]: value };
    });
  };

  const handleUpdateFrameGlass = (
    frameId: string,
    changes: Partial<Pick<FrameGlassDraft, "clearviewEnabled" | "price">>,
  ) => {
    setOrderExtrasError(null);
    setFrameGlassDrafts((prev) =>
      prev.map((draft) =>
        draft.frameId === frameId ? { ...draft, ...changes } : draft,
      ),
    );
  };

  const handleTogglePaperweightReceived = async (next: boolean) => {
    if (!paperweight?.paperWeightId) return;

    setProductionError(null);
    setPaperweightReceivedDraft(next);

    try {
      await updatePaperweight({
        id: paperweight.paperWeightId,
        quantity: paperweight.quantity ?? 1,
        price: paperweight.price ?? 0,
        paperweightReceived: next,
      });
    } catch {
      setPaperweightReceivedDraft((prev) => !prev);
      setProductionError("Couldn’t update whether the paperweight was received. Try again.");
      return;
    }

    try {
      await syncCompletionDrivenStatus({ paperweightReceived: next });
    } catch {
      // Completion status is secondary to saving the checkbox itself.
    }
  };

  const handleToggleArtworkComplete = async (next: boolean) => {
    if (!order?.orderId) return;
    setProductionError(null);
    const previous = artworkCompleteDraft;
    setArtworkCompleteDraft(next);
    try {
      await updateOrderCompletion({
        orderId: order.orderId,
        artworkComplete: next,
      });
    } catch {
      setArtworkCompleteDraft(previous);
      setProductionError("Couldn’t save the artwork completion change. Try again.");
      return;
    }

    try {
      await syncCompletionDrivenStatus({ artworkComplete: next });
    } catch {
      // Completion status is secondary to saving the checkbox itself.
    }
  };

  const handleToggleMountCut = async (next: boolean) => {
    if (!order?.orderId) return;
    setProductionError(null);
    const previous = mountCutDraft;
    setMountCutDraft(next);
    try {
      await updateOrderCompletion({
        orderId: order.orderId,
        mountCut: next,
      });
    } catch {
      setMountCutDraft(previous);
      setProductionError("Couldn’t save the mount cut change. Try again.");
    }
  };

  const handleToggleFramingComplete = async (next: boolean) => {
    if (!order?.orderId) return;
    setProductionError(null);
    const previous = framingCompleteDraft;
    setFramingCompleteDraft(next);
    try {
      await updateOrderCompletion({
        orderId: order.orderId,
        framingComplete: next,
      });
    } catch {
      setFramingCompleteDraft(previous);
      setProductionError("Couldn’t save the framing completion change. Try again.");
      return;
    }

    try {
      await syncCompletionDrivenStatus({ framingComplete: next });
    } catch {
      // Completion status is secondary to saving the checkbox itself.
    }
  };

  const openEditModal = (
    stage: FormStage,
    bouquetId: string | null | undefined,
    trigger: HTMLElement | null,
  ) => {
    setEditorOpener(trigger);
    setCurrentFormStage(stage);
    setSelectedBouquetId(bouquetId ?? null);
    setIsEditModalOpen(true);
  };

  const openSms = (template?: SmsType) => {
    setSmsTemplate(template);
    setIsSmsOpen(true);
  };

  const openMessageAction = (trigger: HTMLButtonElement, template?: SmsType) => {
    actionDialog.current = { kind: template ? "sms" : "email", trigger };
    if (template) openSms(template);
    else setIsEmailDrawerOpen(true);
  };

  const highlightActionDialog = (kind: ActionDialog, dialog: HTMLElement) => {
    if (actionDialog.current?.kind === kind) highlightTarget(dialog);
  };

  const restoreActionFocus = (kind: ActionDialog, event: Event) => {
    const source = actionDialog.current;
    if (source?.kind !== kind) return;

    actionDialog.current = null;
    if (source.trigger.isConnected) {
      event.preventDefault();
      source.trigger.focus({ preventScroll: true });
    }
  };

  const changeStatus = (status: OrdersOrderStatusOptions, focusNext = false) => {
    // The mutation renders a local error if the transition fails.
    void handleUpdateStatus(status)
      .then(() => {
        if (focusNext) requestAnimationFrame(() => revealSection("order-next"));
      })
      .catch(() => {});
  };

  const runNextAction = (trigger: HTMLButtonElement) => {
    const section = nextActionSections[nextAction.id];
    if (section) return revealSection(section);

    switch (nextAction.id) {
      case "email-recommendation": return openMessageAction(trigger);
      case "follow-up-choices":
        return openMessageAction(trigger, canTextCustomer ? "chase_to_choose" : undefined);
      case "confirm-choices": return changeStatus("chosen", true);
      case "start-production": return changeStatus("in_progress", true);
      case "mark-ready": return changeStatus("ready", true);
      case "contact-customer":
        return openMessageAction(trigger, canEmailCustomer ? undefined : "order_ready");
      case "complete-handover": return changeStatus("left_the_studio", true);
      case "edit-customer":
        actionDialog.current = { kind: "customer", trigger };
        return openEditModal("customer_data", undefined, trigger);
      case "none": return;
    }
  };

  const handleDeleteOrder = async () => {
    if (!order?.orderId) return;

    const label = order.orderNo ?? order.orderId;
    const confirmed = window.confirm(`Delete order ${label}?`);
    if (!confirmed) return;

    await deleteOrder();
    navigate("/");
  };

  const { mutateAsync: sendSmsMessage, isPending: isSendingSms } = useMutation({
    mutationFn: (payload: {
      type: SmsType;
      message: string;
      sender?: string;
    }) => {
      if (!order?.orderId) {
        throw new Error("Missing order ID");
      }
      const balanceDue = formatCurrency(invoiceTotals.balanceDue ?? 0);
      const totalBalance = formatCurrency(invoiceTotals.grandTotal ?? 0);
      return sendSms({
        orderId: order.orderId,
        type: payload.type,
        message: payload.message,
        sender: payload.sender,
        balanceDue: balanceDue ?? undefined,
        totalBalance: totalBalance ?? undefined,
      });
    },
    onSuccess: (_response, draft) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      if (draft.type === "order_ready") {
        queryClient.invalidateQueries({ queryKey: READY_CONTACT_QUERY_KEY });
      }
      if (order?.orderId) {
        queryClient.invalidateQueries({
          queryKey: ["customer", order.orderId],
        });
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["sms_logs", order?.orderId] });
    },
  });

  const orderLabel = order?.orderNo ?? order?.orderId ?? "";
  const productionChecks = [
    ...(hasFrames ? [
      { id: "artwork", label: "Artwork complete", checked: artworkCompleteDraft, disabled: isSavingCompletion, onChange: handleToggleArtworkComplete },
      { id: "mount", label: "Mount cut", checked: mountCutDraft, disabled: isSavingCompletion, onChange: handleToggleMountCut },
      { id: "framing", label: "Framing complete", checked: framingCompleteDraft, disabled: isSavingCompletion, onChange: handleToggleFramingComplete },
    ] : []),
    ...(hasPaperweight ? [
      { id: "paperweight", label: "Paperweight received", checked: paperweightReceivedDraft, disabled: isSavingPaperweight, onChange: handleTogglePaperweightReceived },
    ] : []),
  ];

  if (!orderId) {
    return (
      <main tabIndex={-1} className={styles.page}>
        <p className={styles.state}>Missing order ID.</p>
      </main>
    );
  }

  if (isLoadingCustomer) {
    return (
      <main tabIndex={-1} className={styles.page}>
        <p role="status" className={styles.state}>Loading order…</p>
      </main>
    );
  }

  if (isCustomerError || !customer || !order) {
    return (
      <main tabIndex={-1} className={styles.page}>
        <div className={styles.state}>
          <p role="alert">We couldn't load this order.</p>
          <Link className={styles.backLink} to={ordersHref} state={{ worklistQuery }}>← Orders</Link>
        </div>
      </main>
    );
  }

  return (
    <main ref={page} tabIndex={-1} className={styles.page} aria-labelledby="order-heading">
      <OrderHeader
        orderLabel={`${orderLabel}`}
        backTo={ordersHref}
        invoiceHref={`/invoice-preview?${new URLSearchParams({ orderId: order.orderId })}`}
        worklistSearch={worklistSearch}
        worklistQuery={worklistQuery}
        customerName={customer.displayName}
        customerEmail={customer.email}
        customerPhone={customer.phoneNumber}
        status={orderStatusDraft}
        paymentStatus={paymentStatus}
        occasionDate={order.occasionDate}
        requiredBy={order.requiredBy}
        outstanding={outstandingBalance}
        actions={(
          <OrderActionsBar
            orderStatus={orderStatusDraft}
            onOpenEmailActions={() => setIsEmailDrawerOpen(true)}
            onOpenSms={() => openSms()}
            onOpenSmsLogs={() => setSmsLogsOpen(true)}
            onEditCustomer={(trigger) => openEditModal("customer_data", undefined, trigger)}
            editCustomerDisabled={orderStatusDraft === "left_the_studio" && paymentStatus === "final_balance_paid"}
            onUpdateStatus={changeStatus}
            isUpdatingStatus={isUpdatingStatus}
            isStatusDisabled={isOrderStatusDisabled}
            emailDisabled={isCancelled}
            smsDisabled={!canTextCustomer}
            onDelete={handleDeleteOrder}
            isDeleting={isDeleting}
            showDelete={canDeleteOrder}
          />
        )}
      />
      <div className={styles.workspace}>
        <section id="order-next" tabIndex={-1} className={styles.next} aria-labelledby="order-next-action">
          <h2 id="order-next-action">{nextAction.id === "none" ? nextAction.label : "Next action"}</h2>
          <p>{nextAction.description}</p>
          {nextAction.id !== "none" && (
            <button
              ref={nextActionButton}
              type="button"
              className={styles.primaryButton}
              onClick={({ currentTarget }) => runNextAction(currentTarget)}
              disabled={isUpdatingStatus}
            >
              {nextAction.label} <ArrowRightIcon aria-hidden="true" />
            </button>
          )}
          {statusError && <p role="alert" className={styles.error}>{statusError}</p>}
        </section>
        <div className={styles.activity}>
          <OrderActivityTimeline
            orderId={order.orderId}
            createdAt={order.created}
            payments={paymentSnapshot?.payments}
            paymentsLoading={isLoadingPayments}
            paymentsError={isPaymentsError}
            onRetryPayments={refetchPayments}
            emailLogs={emailLogs}
            emailLoading={isLoadingLogs}
            emailError={isLogsError}
            onRetryEmails={refetchEmailLogs}
          />
        </div>
        <div className={styles.details}>
          <OrderProductionChecklist checks={productionChecks} error={productionError} />
          <section className={styles.panel} aria-labelledby="order-items-heading">
            <header className={styles.panelHeading}>
              <h2 id="order-items-heading">Order items</h2>
            </header>
            <OrderItems
              lineItems={lineItems}
              paperweight={paperweight}
              onEditFrame={(frameId, trigger) => openEditModal("bouquet_data", frameId, trigger)}
              onEditPaperweight={(trigger) => openEditModal("paperweight_data", undefined, trigger)}
              isSavingPaperweight={isSavingPaperweight}
            />
          </section>
          <details id="order-payments" tabIndex={-1} className={styles.editor}>
            <summary>Manage payments</summary>
            <div className={styles.editorContent}>
              <OrderPaymentsCard
                payments={paymentSnapshot?.payments ?? []}
                isLoading={isLoadingPayments}
                isError={isPaymentsError}
                isSaving={isSavingPayment || isUpdatingPayment}
                outstanding={outstandingBalance}
                orderRequiredBy={order.requiredBy}
                orderArtistHours={order.artistHours ?? null}
                isPaperweightOnly={hasPaperweight && !hasFrames}
                onCreate={addPayment}
                onUpdate={updatePayment}
                disabled={isCancelled}
              />
            </div>
          </details>
          <details className={styles.editor}>
            <summary>Order extras and notes</summary>
            <div className={styles.editorContent}>
              <OrderExtrasAccordion
                orderExtras={orderExtrasDraft}
                frameGlassDrafts={frameGlassDrafts}
                summary={orderExtrasSummary}
                onUpdateField={handleUpdateExtrasField}
                onUpdateFrameGlass={handleUpdateFrameGlass}
                onSave={handleSaveExtras}
                isSaving={isSavingExtras || isSavingFrameGlassDrafts}
                isSaveDisabled={isOrderExtrasSaveDisabled}
                error={orderExtrasError}
              />
            </div>
          </details>
          {orderStatusDraft === "to_choose" && recommendationReminderSummary.nextReminderDueDate && (
            <p className={styles.reminder}>Next recommendation reminder due {formatDate(recommendationReminderSummary.nextReminderDueDate)}.</p>
          )}
        </div>
      </div>
      <CreateNewOrderModal
        modalMode={modalMode}
        isModalOpen={isEditModalOpen}
        onCancel={() => {
          if (actionDialog.current?.kind === "customer") actionDialog.current = null;
          setIsEditModalOpen(false);
          setSelectedBouquetId(null);
        }}
        onOpenFocus={(dialog) => highlightActionDialog("customer", dialog)}
        setCurrentFormStage={setCurrentFormStage}
        currentFormStage={currentFormStage}
        currentCustomerForm={currentCustomerForm}
        selectedBouquetId={selectedBouquetId}
        returnFocusTo={editorOpener}
      />
      <EmailActionsDrawer
        open={isEmailDrawerOpen}
        onOpenChange={setIsEmailDrawerOpen}
        onOpenFocus={(dialog) => highlightActionDialog("email", dialog)}
        onCloseFocus={(event) => restoreActionFocus("email", event)}
        actions={EMAIL_ACTIONS}
        onSend={sendEmail}
        emailStatus={emailStatus}
        canSendEmails={canSendOrderEmails}
        isActionDisabled={(action) =>
          action.key === "invoice"
            ? !canSendInvoice
            : action.key === "delivery_collect"
              ? orderStatusDraft !== "ready"
              : false
        }
        actionDisabledMessage={(action) =>
          action.key === "invoice" && !canSendInvoice
            ? "Second deposit must be paid to send invoice."
            : action.key === "delivery_collect" &&
                orderStatusDraft !== "ready"
              ? "Order must be Ready to send this email."
              : null
        }
        disabledMessage={
          isCancelled ? "Emails are disabled for cancelled orders." : undefined
        }
        logs={emailLogs ?? []}
        isLoadingLogs={isLoadingLogs}
        isLogsError={Boolean(isLogsError)}
        recommendationReminder={recommendationReminderSummary}
      />
      {order?.orderId && customer ? (
        <SendSmsDialog
          open={isSmsOpen}
          onOpenChange={(next) => setIsSmsOpen(next)}
          onOpenFocus={(dialog) => highlightActionDialog("sms", dialog)}
          onCloseFocus={(event) => restoreActionFocus("sms", event)}
          order={{ id: order.orderId, orderNo: order.orderNo }}
          customer={{
            fullName: customer.displayName,
            firstName: customer.firstName,
            phone: customer.phoneNumber,
          }}
          totals={{
            totalBalance: formatCurrency(invoiceTotals.grandTotal) ?? "",
            balanceDue: formatCurrency(invoiceTotals.balanceDue ?? 0) ?? "",
          }}
          onSend={(payload) => sendSmsMessage(payload)}
          isSending={isSendingSms}
          initialType={smsTemplate}
        />
      ) : null}
      {order?.orderId ? (
        <SmsLogDrawer
          open={smsLogsOpen}
          onOpenChange={setSmsLogsOpen}
          order={{ id: order.orderId, orderNo: order.orderNo }}
        />
      ) : null}
    </main>
  );
};

export default OrderPage;
