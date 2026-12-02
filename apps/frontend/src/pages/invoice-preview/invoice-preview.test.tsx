import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import InvoicePreview from "./invoice-preview";

vi.mock("@/services/pb/client", () => ({
  pb: { baseUrl: "http://localhost:8090", authStore: { token: "test-token" } },
}));

afterEach(() => vi.unstubAllGlobals());

const previewHtml = "<p>Saved invoice</p>";

function renderPreview(search = "?orderId=order-1") {
  render(
    <MemoryRouter initialEntries={[{
      pathname: "/invoice-preview",
      search,
      state: { payload: { totals: { grandTotal: 999 } } },
    }]}>
      <InvoicePreview />
    </MemoryRouter>,
  );
}

it("requests preview and PDF by saved order ID", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(previewHtml))
    .mockResolvedValueOnce(new Response("PDF unavailable", { status: 503 }));
  vi.stubGlobal("fetch", fetch);

  renderPreview();

  expect(screen.getByRole("link", { name: "Back to order" })).toHaveAttribute("href", "/order/order-1");
  expect(await screen.findByTitle("Invoice preview")).toHaveAttribute("srcdoc", previewHtml);
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t download the PDF");
  expect(screen.getByTitle("Invoice preview")).toHaveAttribute("srcdoc", previewHtml);

  const request = expect.objectContaining({
    method: "POST",
    headers: { Authorization: "test-token", "Content-Type": "application/json" },
    body: JSON.stringify({ orderId: "order-1" }),
  });
  expect(fetch).toHaveBeenNthCalledWith(1, "http://localhost:8090/api/invoice/preview", request);
  expect(fetch).toHaveBeenNthCalledWith(2, "http://localhost:8090/api/invoice/pdf", request);
});

it("retries a failed preview", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }))
    .mockResolvedValueOnce(new Response(previewHtml));
  vi.stubGlobal("fetch", fetch);

  renderPreview();

  const loading = screen.getByRole("status");
  const previewArea = loading.parentElement;
  const backLink = screen.getByRole("link", { name: "Back to order" });
  const downloadButton = screen.getByRole("button", { name: "Download PDF" });
  expect(loading).toHaveTextContent("Loading invoice preview");
  expect(previewArea).not.toBe(screen.getByRole("main"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load the invoice preview");
  fireEvent.click(screen.getByRole("button", { name: "Retry preview" }));
  await waitFor(() => expect(screen.getByTitle("Invoice preview")).toHaveAttribute("srcdoc", previewHtml));

  expect(screen.getByRole("region", { name: "Invoice document" }).parentElement).toBe(previewArea);
  expect(screen.getByRole("link", { name: "Back to order" })).toBe(backLink);
  expect(screen.getByRole("button", { name: "Download PDF" })).toBe(downloadButton);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("provides a way back to orders when the link has no order ID", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);

  renderPreview("");

  expect(screen.getByRole("link", { name: "Back to orders" })).toHaveAttribute("href", "/");
  expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});
