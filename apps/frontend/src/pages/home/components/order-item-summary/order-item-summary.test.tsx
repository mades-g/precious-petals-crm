import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import type { FrameExtras } from "@/api/types";
import type { OrderFrame, OrderPaperweight } from "@/pages/order/types";

import OrderItemSummary from "./order-item-summary";

const makeExtras = (values: Partial<FrameExtras> = {}): FrameExtras => ({
  framePrice: null,
  mountPrice: null,
  glassPrice: null,
  glassEngravingPrice: null,
  measuredWidthIn: null,
  measuredHeightIn: null,
  recommendedSizeWidthIn: null,
  recommendedSizeHeightIn: null,
  ...values,
});

const makeFrame = (values: Partial<OrderFrame>) => ({
  frameId: "frame-1",
  frameType: "Oak",
  recommendedSize: "30x15 inches",
  measuredSize: "18x12 inches",
  layout: "Hand tied side profile",
  preservationType: "3D",
  price: 942,
  glassType: "Conservation glass",
  inclusions: "No",
  mountColour: "No Second Mount",
  extras: null,
  ...values,
}) as OrderFrame;

const makePaperweight = (values: Partial<NonNullable<OrderPaperweight>> = {}) => ({
  paperWeightId: "paperweight-1",
  quantity: 2,
  price: 200,
  ...values,
}) as NonNullable<OrderPaperweight>;

it("shows every frame, saved extras, and the total for the ordered paperweights", () => {
  const frames = [
    makeFrame({
      mountColour: "Sage",
      inclusions: "Buttonhole",
      glassType: "Clearview uv glass",
      glassEngraving: "Keepsake",
      extras: makeExtras({ framePrice: 999, mountPrice: "30" as unknown as number, glassPrice: 32, glassEngravingPrice: 5 }),
    }),
    makeFrame({
      frameId: "frame-2",
      recommendedSize: "12x12 inches",
      layout: "Meadow",
      preservationType: "Pressed",
      price: 0,
      extras: makeExtras({ framePrice: 377.5 }),
    }),
  ];
  render(<OrderItemSummary frames={frames} paperweight={makePaperweight({ paperweightReceived: false })} />);

  const [first, second, paperweight] = within(screen.getByRole("list", { name: "Order items" })).getAllByRole("listitem");
  expect(first).toHaveTextContent("30 × 15 inches");
  expect(first).toHaveTextContent("£942.00");
  expect(first).toHaveTextContent("Oak · Hand tied side profile · 3D");
  expect(first).toHaveTextContent("Additional mount – Sage (£30.00) · Buttonhole · Clearview UV glass (£32.00) · Engraving – Keepsake (£5.00)");
  expect(second).toHaveTextContent("12 × 12 inches");
  expect(second).toHaveTextContent("£377.50");
  expect(second).toHaveTextContent("Meadow · Pressed");
  expect(second).not.toHaveTextContent("No Second Mount");
  expect(paperweight).toHaveTextContent("2 paperweights");
  expect(paperweight).toHaveTextContent("Total £200.00");
  expect(paperweight).toHaveTextContent("Not received");
});

it("labels a measured fallback, omits invalid sizes, and distinguishes unknown receipt status", () => {
  const frames = [
    makeFrame({ recommendedSize: "0x15 inches", measuredSize: "12x10 inches" }),
    makeFrame({ frameId: "frame-2", recommendedSize: null, measuredSize: "x inches", frameType: "Beech" }),
  ];
  render(<OrderItemSummary frames={frames} paperweight={makePaperweight({ quantity: 1 })} />);

  expect(screen.getByText("Measured 12 × 10 inches")).toBeInTheDocument();
  expect(screen.getByText("Beech")).toBeInTheDocument();
  expect(screen.queryByText("x inches")).not.toBeInTheDocument();
  expect(screen.getByText("1 paperweight")).toBeInTheDocument();
  expect(screen.getByText("Receipt not recorded")).toBeInTheDocument();
});

it("shows when an order has no recorded items", () => {
  render(<OrderItemSummary frames={[]} paperweight={null} />);

  expect(screen.getByText("No items recorded")).toBeInTheDocument();
});
