import { Theme } from "@radix-ui/themes";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import OrderExtrasAccordion from "./OrderExtrasAccordion";

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterAll(() => vi.unstubAllGlobals());

it("names each option and price and accepts native form submission", () => {
  const onUpdateField = vi.fn();
  const onSave = vi.fn();

  render(
    <Theme>
      <OrderExtrasAccordion
        orderExtras={{
          replacementFlowers: true,
          replacementFlowersPrice: 8,
          collection: false,
          collectionPrice: null,
          delivery: false,
          deliveryPrice: null,
          recreateButtonhole: false,
          recreateButtonholePrice: null,
          returnUnusedFlowers: false,
          returnUnusedFlowersPrice: null,
          notes: "",
        }}
        frameGlassDrafts={[{ frameId: "frame-1", label: "Bouquet #1", clearviewEnabled: false, price: null }]}
        summary={[]}
        onUpdateField={onUpdateField}
        onUpdateFrameGlass={vi.fn()}
        onSave={onSave}
        isSaving={false}
        isSaveDisabled={false}
      />
    </Theme>,
  );

  expect(screen.getByRole("checkbox", { name: "Replacement flowers" })).toBeChecked();
  expect(screen.getByRole("spinbutton", { name: "Replacement flowers price (£)" })).toHaveValue(8);
  expect(screen.getByRole("spinbutton", { name: "Clearview UV glass for Bouquet #1 price (£)" })).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Studio notes" } });
  expect(onUpdateField).toHaveBeenCalledWith("notes", "Studio notes");

  fireEvent.submit(screen.getByRole("form", { name: "Order extras and notes" }));
  expect(onSave).toHaveBeenCalledOnce();
});
