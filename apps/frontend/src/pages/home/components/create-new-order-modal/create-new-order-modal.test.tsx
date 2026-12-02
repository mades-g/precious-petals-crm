import { useState } from "react";
import { Theme } from "@radix-ui/themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import CreateNewOrderModal, { type FormStage } from "./create-new-order-modal";
import styles from "./order-form-dialog.module.css";
import { editOrderStage } from "./services/edit-order.service";

vi.mock("./services/edit-order.service", () => ({ editOrderStage: vi.fn() }));

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterAll(() => vi.unstubAllGlobals());

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
beforeAll(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); });
afterAll(() => { HTMLElement.prototype.scrollIntoView = originalScrollIntoView; });

const savedCustomer = {
  orderNo: 1024,
  firstName: "Avery",
  surname: "Example",
  email: "avery@example.test",
  telephone: "07700900100",
  howRecommended: "Google",
  occasionDate: "2026-12-15",
  billingAddressLine1: "1 Example Lane",
  billingTown: "Exampleton",
  billingPostcode: "ZZ1 1ZZ",
  deliverySameAsBilling: true,
};

function EditForm({ startAt = "customer_data" }: { startAt?: FormStage }) {
  const [open, setOpen] = useState(true);
  const [stage, setStage] = useState(startAt);

  return (
    <CreateNewOrderModal
      isModalOpen={open}
      onCancel={() => setOpen(false)}
      modalMode="edit"
      currentFormStage={stage}
      setCurrentFormStage={setStage}
      currentCustomerForm={savedCustomer}
    />
  );
}

function CreateFormLauncher({ startAt }: { startAt: FormStage }) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState(startAt);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);

  return (
    <>
      <button type="button">Another action</button>
      <button
        type="button"
        onClick={(event) => {
          setTrigger(event.currentTarget);
          setStage(startAt);
          setOpen(true);
        }}
      >
        Open order form
      </button>
      <CreateNewOrderModal
        isModalOpen={open}
        onCancel={() => setOpen(false)}
        modalMode="create"
        currentFormStage={stage}
        setCurrentFormStage={setStage}
        currentCustomerForm={null}
        returnFocusTo={trigger}
      />
    </>
  );
}

const renderCreateStep = (startAt: FormStage) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Theme><CreateFormLauncher startAt={startAt} /></Theme>
    </QueryClientProvider>,
  );
  const opener = screen.getByRole("button", { name: "Open order form" });
  screen.getByRole("button", { name: "Another action" }).focus();
  fireEvent.click(opener);
  return opener;
};

const mockHeightFrames = (wrapper: HTMLDivElement, height: () => number) => {
  const measure = () => new DOMRect(0, 0, 500, height());
  vi.spyOn(wrapper, "getBoundingClientRect").mockImplementation(measure);
  vi.spyOn(wrapper.firstElementChild!, "getBoundingClientRect").mockImplementation(measure);
  const animate = vi.fn().mockReturnValue({ cancel: vi.fn(), playState: "running" });
  wrapper.animate = animate;
  return () => animate.mock.calls.map(([frames]) => (frames as Keyframe[]).map(({ height }) => height));
};

test("an edit stays open on failure, retains input, and prevents duplicate saves while pending", async () => {
  type EditResult = Awaited<ReturnType<typeof editOrderStage>>;
  let finishFirstSave!: (result: EditResult) => void;
  vi.mocked(editOrderStage)
    .mockImplementationOnce(() => new Promise((resolve) => { finishFirstSave = resolve; }))
    .mockResolvedValueOnce({ ok: true });

  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <Theme><EditForm /></Theme>
    </QueryClientProvider>,
  );

  const surname = await screen.findByRole("textbox", { name: "Surname" });
  fireEvent.change(surname, { target: { value: "Edited Example" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  const pending = await screen.findByRole("button", { name: "Saving…" });
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  expect(editOrderStage).toHaveBeenCalledTimes(1);

  await act(async () => finishFirstSave({ ok: false, error: "Could not save this edit." }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not save this edit.");
  expect(surname).toHaveValue("Edited Example");
  expect(screen.getByRole("dialog", { name: "Edit customer details" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(editOrderStage).toHaveBeenCalledTimes(2);
  expect(editOrderStage).toHaveBeenLastCalledWith(expect.objectContaining({
    stage: "customer_data",
    values: expect.objectContaining({ surname: "Edited Example" }),
  }));
});

test("continuing and going back focus the current step, and Escape returns to the explicit opener", async () => {
  const opener = renderCreateStep("bouquet_data");
  const dialog = screen.getByRole("dialog", { name: "New order" });
  const form = within(dialog);
  expect(form.getByRole("heading", { name: "New order" })).toHaveFocus();
  fireEvent.click(form.getByRole("button", { name: "Continue to paperweight" }));
  await waitFor(() => expect(form.getByRole("heading", { name: "Paperweight" })).toHaveFocus());
  expect(form.getByText("Paperweight", { selector: "li > span" }).parentElement).toHaveAttribute("aria-current", "step");

  fireEvent.click(form.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(form.getByRole("heading", { name: "Bouquets" })).toHaveFocus());

  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(opener).toHaveFocus());
});

test.each([false, true])("discloses the delivery address with reduced motion set to %s", (reducedMotion) => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({ matches: reducedMotion });
  try {
    renderCreateStep("customer_data");
    const delivery = screen.getByRole("group", { name: "Delivery address" });
    const fields = within(delivery);
    const checkbox = fields.getByRole("checkbox", { name: "Same as billing address" });
    const addressLine = () => fields.queryByRole("textbox", { name: "Address line 1" });
    const frames = mockHeightFrames(delivery.querySelector<HTMLDivElement>(`.${styles.heightTransition}`)!, () => addressLine() ? 200 : 0);

    checkbox.focus();
    expect(addressLine()).not.toBeInTheDocument();
    fireEvent.click(checkbox);
    expect(addressLine()).toBeVisible();
    expect(checkbox).toHaveFocus();
    fireEvent.change(addressLine()!, { target: { value: "6 Test Lane" } });

    fireEvent.click(checkbox);
    expect(addressLine()).not.toBeInTheDocument();
    expect(checkbox).toHaveFocus();
    fireEvent.click(checkbox);
    expect(addressLine()).toHaveValue("6 Test Lane");
    expect(frames()).toEqual(reducedMotion ? [] : [["0px", "200px"], ["200px", "0px"], ["0px", "200px"]]);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test.each([
  { mode: "create", reducedMotion: false },
  { mode: "edit", reducedMotion: false },
  { mode: "create", reducedMotion: true },
])("resizes the $mode paperweight form with reduced motion set to $reducedMotion", async ({ mode, reducedMotion }) => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({ matches: reducedMotion });
  try {
    if (mode === "create") {
      renderCreateStep("paperweight_data");
    } else {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <Theme><EditForm startAt="paperweight_data" /></Theme>
        </QueryClientProvider>,
      );
    }

    const dialog = screen.getByRole("dialog");
    const form = within(dialog);
    const paperweight = dialog.querySelectorAll<HTMLDivElement>(`.${styles.heightTransition}`)[1];
    const frames = mockHeightFrames(paperweight, () => form.queryByRole("spinbutton", { name: "Quantity" }) ? 180 : 72);

    fireEvent.click(form.getByRole("button", { name: "Add paperweight" }));
    await waitFor(() => expect(form.getByRole("spinbutton", { name: "Quantity" })).toHaveFocus());

    fireEvent.click(form.getByRole("button", { name: "Remove paperweight" }));
    await waitFor(() => expect(form.getByRole("button", { name: "Add paperweight" })).toHaveFocus());
    expect(frames()).toEqual(reducedMotion ? [] : [["72px", "180px"], ["180px", "72px"]]);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test("removing a bouquet focuses the next bouquet or the new Add bouquet button", async () => {
  renderCreateStep("bouquet_data");
  fireEvent.click(screen.getByRole("button", { name: "Add bouquet" }));
  fireEvent.click(screen.getByRole("button", { name: "Add another bouquet" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove bouquet 1" }));
  const measured = screen.getByRole("group", { name: "Measured size (in)" });
  await waitFor(() => expect(within(measured).getByRole("spinbutton", { name: "Width" })).toHaveFocus());

  fireEvent.click(screen.getByRole("button", { name: "Remove bouquet 1" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Add bouquet" })).toHaveFocus());
});

test.each([false, true])("changes step and bouquet heights with reduced motion set to %s", async (reducedMotion) => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({ matches: reducedMotion });
  try {
    renderCreateStep("bouquet_data");
    const dialog = screen.getByRole("dialog", { name: "New order" });
    const form = within(dialog);
    const wrappers = () => dialog.querySelectorAll<HTMLDivElement>(`.${styles.heightTransition}`);
    const stepFrames = mockHeightFrames(wrappers()[0], () =>
      form.queryByRole("heading", { name: "Paperweight" }) ? 110 : 170,
    );
    fireEvent.click(form.getByRole("button", { name: "Continue to paperweight" }));
    await waitFor(() => expect(form.getByRole("heading", { name: "Paperweight" })).toHaveFocus());
    fireEvent.click(form.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(form.getByRole("heading", { name: "Bouquets" })).toHaveFocus());
    expect(stepFrames()).toEqual(reducedMotion ? [] : [["170px", "110px"], ["110px", "170px"]]);

    const bouquetFrames = mockHeightFrames(wrappers()[1], () =>
      80 + form.queryAllByRole("heading", { name: /^Bouquet \d+$/ }).length * 300,
    );
    fireEvent.click(form.getByRole("button", { name: "Add bouquet" }));
    fireEvent.click(form.getByRole("button", { name: "Add another bouquet" }));
    expect(form.getByRole("heading", { name: "Bouquet 2" })).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Remove bouquet 2" }));
    expect(form.queryByRole("heading", { name: "Bouquet 2" })).not.toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Remove bouquet 1" }));
    expect(form.getByRole("button", { name: "Add bouquet" })).toHaveFocus();
    expect(bouquetFrames()).toEqual(reducedMotion ? [] : [
      ["80px", "380px"], ["380px", "680px"], ["680px", "380px"], ["380px", "80px"],
    ]);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test("an unfinished bouquet stays on the Bouquets step and focuses the first missing detail", async () => {
  renderCreateStep("bouquet_data");
  fireEvent.click(screen.getByRole("button", { name: "Add bouquet" }));

  const measured = screen.getByRole("group", { name: "Measured size (in)" });
  const width = within(measured).getByRole("spinbutton", { name: "Width" });
  const height = within(measured).getByRole("spinbutton", { name: "Height" });
  fireEvent.change(width, { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue to paperweight" }));

  await waitFor(() => expect(height).toHaveFocus());
  expect(height).toHaveAttribute("aria-invalid", "true");
  expect(height).toHaveAccessibleDescription("Required");
  expect(screen.getByRole("alert")).toHaveTextContent("Complete or remove any unfinished bouquets");
  expect(width).toHaveValue(12);
  expect(screen.getByRole("heading", { name: "Bouquets" })).toBeVisible();
});

test("returning to review requires a complete bouquet and allows a missing second mount", async () => {
  renderCreateStep("review_data");
  fireEvent.click(screen.getByRole("button", { name: "Add bouquets" }));
  fireEvent.click(screen.getByRole("button", { name: "Add bouquet" }));
  fireEvent.click(screen.getByRole("button", { name: "Return to review" }));

  const measured = within(screen.getByRole("group", { name: "Measured size (in)" }));
  const recommended = within(screen.getByRole("group", { name: "Recommended frame size (in)" }));
  await waitFor(() => expect(measured.getByRole("spinbutton", { name: "Width" })).toHaveFocus());

  fireEvent.change(measured.getByRole("spinbutton", { name: "Width" }), { target: { value: "10" } });
  fireEvent.change(measured.getByRole("spinbutton", { name: "Height" }), { target: { value: "12" } });
  fireEvent.change(recommended.getByRole("spinbutton", { name: "Width" }), { target: { value: "14" } });
  fireEvent.change(recommended.getByRole("spinbutton", { name: "Height" }), { target: { value: "16" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Frame price (£)" }), { target: { value: "120" } });

  for (const [label, option] of [
    ["Layout", "Hand tied birds eye"],
    ["Preservation type", "3D"],
    ["Frame type", "Black"],
    ["Mount colour", "No Second Mount"],
  ]) {
    fireEvent.keyDown(screen.getByRole("combobox", { name: label }), { key: "ArrowDown" });
    fireEvent.keyDown(await screen.findByRole("option", { name: option }), { key: "Enter" });
  }

  expect(screen.getByRole("spinbutton", { name: "Mount price (£)" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Return to review" }));
  expect(await screen.findByRole("heading", { name: "Review order" })).toHaveFocus();
  expect(screen.getByRole("heading", { name: "Bouquet 1" })).toBeInTheDocument();
});
