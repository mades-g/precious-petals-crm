import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";

import OrderHeader from "./OrderHeader";

function InvoiceDestination() {
  const { state } = useLocation();
  return <p>{state?.worklistSearch}, {state?.worklistQuery}</p>;
}

test("links directly to the invoice and keeps the originating worklist context", () => {
  render(
    <MemoryRouter initialEntries={["/order/order-1"]}>
      <Routes>
        <Route path="/order/:orderId" element={(
          <OrderHeader
            orderLabel="1"
            backTo="/?view=overdue"
            invoiceHref="/invoice-preview?orderId=order-1"
            worklistSearch="view=overdue"
            worklistQuery="Casey"
            customerName="Casey Example"
            status="to_choose"
            paymentStatus="first_deposit_paid"
            actions={<button type="button">More actions</button>}
          />
        )} />
        <Route path="/invoice-preview" element={<InvoiceDestination />} />
      </Routes>
    </MemoryRouter>,
  );

  const invoiceLink = screen.getByRole("link", { name: "Preview invoice" });
  expect(invoiceLink).toHaveAttribute("href", "/invoice-preview?orderId=order-1");
  fireEvent.click(invoiceLink);
  expect(screen.getByText("view=overdue, Casey")).toBeInTheDocument();
});
