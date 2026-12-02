import { mapBouquetToFrameItemPayload } from "@/api/mappers/frame-item.mapper";
import { hasPaperweightDetails } from "@/api/mappers/paperweight.mapper";
import { CLEARVIEW_GLASS_TYPE, DEFAULT_FRAME_GLASS_TYPE } from "@/services/pb/constants";

import type {
  BouquetItemFormValues,
  CreateOrderFormValues,
} from "../create-new-customer-form/create-new-customer-form";

const isFiniteNumber = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

export const firstUnfinishedBouquetField = (bouquet: BouquetItemFormValues) => {
  const glassType = bouquet.glassType || DEFAULT_FRAME_GLASS_TYPE;
  const completedFields = {
    measuredWidthIn: isFiniteNumber(bouquet.measuredWidthIn),
    measuredHeightIn: isFiniteNumber(bouquet.measuredHeightIn),
    recommendedSizeWidthIn: isFiniteNumber(bouquet.recommendedSizeWidthIn),
    recommendedSizeHeightIn: isFiniteNumber(bouquet.recommendedSizeHeightIn),
    layout: Boolean(bouquet.layout),
    preservationType: Boolean(bouquet.preservationType),
    frameType: Boolean(bouquet.frameType),
    framePrice: isFiniteNumber(bouquet.framePrice),
    mountColour: Boolean(bouquet.mountColour),
    mountPrice: bouquet.mountColour === "No Second Mount" || isFiniteNumber(bouquet.mountPrice),
    glassPrice: glassType !== CLEARVIEW_GLASS_TYPE || isFiniteNumber(bouquet.glassPrice),
  };

  return (Object.keys(completedFields) as (keyof typeof completedFields)[])
    .find((field) => !completedFields[field]);
};

const toPence = (amount: number) => {
  const absolutePence = Math.abs(amount * 100);
  return Math.sign(amount) * Math.round(absolutePence + absolutePence * Number.EPSILON);
};

const reviewBouquet = (item: BouquetItemFormValues, position: number) => {
  const { price, extras, glassType } = mapBouquetToFrameItemPayload(item);
  const optionalCharges = [
    { label: "Additional mount", amount: extras.mountPrice },
    { label: "Clearview UV glass", amount: extras.glassPrice },
    { label: "Glass engraving", amount: extras.glassEngravingPrice },
  ];
  const charges = [{ label: "Frame", pence: toPence(price) }];
  for (const { label, amount } of optionalCharges) {
    if (isFiniteNumber(amount) && amount > 0) charges.push({ label, pence: toPence(amount) });
  }

  return {
    item,
    position,
    glassType,
    charges,
    totalPence: charges.reduce((sum, charge) => sum + charge.pence, 0),
  };
};

export const getOrderReview = (values: CreateOrderFormValues) => {
  const draftBouquets = values.bouquets ?? [];
  const bouquets = draftBouquets.flatMap((bouquet, index) =>
    firstUnfinishedBouquetField(bouquet) ? [] : [reviewBouquet(bouquet, index + 1)],
  );

  const { paperweightPrice, paperweightQuantity, hasPaperweight } = values;
  const paperweight = hasPaperweightDetails(values) &&
    isFiniteNumber(paperweightPrice) && isFiniteNumber(paperweightQuantity)
    ? { quantity: paperweightQuantity, totalPence: toPence(paperweightPrice) }
    : null;
  const bouquetsTotalPence = bouquets.reduce((sum, bouquet) => sum + bouquet.totalPence, 0);

  return {
    bouquets,
    incompleteBouquetCount: draftBouquets.length - bouquets.length,
    paperweight,
    hasIncompletePaperweight: !paperweight && (
      hasPaperweight || paperweightQuantity != null || paperweightPrice != null
    ),
    bouquetsTotalPence,
    totalPence: bouquetsTotalPence + (paperweight?.totalPence ?? 0),
  };
};
