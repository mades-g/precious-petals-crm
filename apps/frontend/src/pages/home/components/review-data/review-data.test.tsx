import { fireEvent, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { CLEARVIEW_GLASS_TYPE, DEFAULT_FRAME_GLASS_TYPE } from "@/services/pb/constants";

import type {
  BouquetItemFormValues,
  CreateOrderFormValues,
} from "../create-new-customer-form/create-new-customer-form";
import ReviewData from "./review-data";
import { getOrderReview } from "./review-data-summary";

const bouquet: BouquetItemFormValues = {
  measuredWidthIn: 10,
  measuredHeightIn: 12,
  layout: "Hand tied birds eye",
  recommendedSizeWidthIn: 14,
  recommendedSizeHeightIn: 16,
  preservationType: "3D",
  preservationDate: "",
  frameType: "Black",
  framePrice: 100.005,
  mountColour: "Cream",
  mountPrice: 12.005,
  glassEngraving: "A & B",
  glassEngravingPrice: 7.005,
  glassType: CLEARVIEW_GLASS_TYPE,
  glassPrice: 30.005,
  inclusions: "No",
  specialNotes: "",
};

const values: CreateOrderFormValues = {
  orderNo: 1088,
  title: "Ms",
  firstName: "Ada",
  surname: "Example",
  email: "ada@example.test",
  telephone: "07123 456789",
  howRecommended: "Google",
  deliveryAddress: "",
  occasionDate: "2026-04-21",
  bouquets: [bouquet],
  hasPaperweight: true,
  paperweightQuantity: 3,
  paperweightPrice: 45.005,
  paperweightReceived: false,
  deliverySameAsBilling: true,
  billingAddressLine1: "1 Test Street",
  billingTown: "London",
  billingPostcode: "SW1A 1AA",
};

type ReviewHarnessProps = React.ComponentProps<typeof ReviewData> & {
  defaultValues: CreateOrderFormValues;
};

function ReviewHarness({ defaultValues, ...actions }: ReviewHarnessProps) {
  const form = useForm({ defaultValues });
  return (
    <FormProvider {...form}>
      <ReviewData {...actions} />
    </FormProvider>
  );
}

describe("order review", () => {
  it("includes each saved bouquet charge and the paperweight line total", () => {
    render(
      <ReviewHarness
        defaultValues={values}
        onEditCustomer={vi.fn()}
        onEditBouquets={vi.fn()}
        onEditPaperweight={vi.fn()}
      />,
    );

    const bouquets = within(screen.getByRole("region", { name: "Bouquets" }));
    expect(bouquets.getByText("Glass engraving")).toBeInTheDocument();
    expect(bouquets.getByText("£30.01")).toBeInTheDocument();
    expect(bouquets.getByText("£7.01")).toBeInTheDocument();
    expect(bouquets.getByText("£149.04")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Order total" })).getByText("£194.05"))
      .toBeInTheDocument();
  });

  it("labels skipped sections, keeps edit actions distinct, and reports incomplete items", () => {
    const onEditCustomer = vi.fn();
    const onEditBouquets = vi.fn();
    const onEditPaperweight = vi.fn();
    const draft: CreateOrderFormValues = {
      ...values,
      bouquets: [{ ...bouquet, glassPrice: null }],
      hasPaperweight: false,
      paperweightQuantity: null,
      paperweightPrice: null,
    };
    render(
      <ReviewHarness
        defaultValues={draft}
        onEditCustomer={onEditCustomer}
        onEditBouquets={onEditBouquets}
        onEditPaperweight={onEditPaperweight}
      />,
    );

    expect(screen.getByText("One bouquet still needs required details.")).toBeInTheDocument();
    expect(screen.getByText("No paperweights added.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit customer details" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit bouquets" }));
    fireEvent.click(screen.getByRole("button", { name: "Add paperweight" }));
    expect(onEditCustomer).toHaveBeenCalledOnce();
    expect(onEditBouquets).toHaveBeenCalledOnce();
    expect(onEditPaperweight).toHaveBeenCalledOnce();
  });

  it("omits a stale Clearview charge and retains the engraving on standard glass", () => {
    const summary = getOrderReview({
      ...values,
      bouquets: [{ ...bouquet, glassType: DEFAULT_FRAME_GLASS_TYPE }],
    });

    expect(summary.bouquets[0].charges.map(({ label }) => label)).toEqual([
      "Frame", "Additional mount", "Glass engraving",
    ]);
    expect(summary.totalPence).toBe(16404);
  });
});
