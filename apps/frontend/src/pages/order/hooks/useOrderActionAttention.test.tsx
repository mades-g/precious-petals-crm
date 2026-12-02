import { render, renderHook, screen } from "@testing-library/react";

import { useOrderActionAttention } from "./useOrderActionAttention";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test.each([
  { reducedMotion: false, behavior: "smooth" },
  { reducedMotion: true, behavior: "instant" },
])("opens and focuses the payment disclosure with $behavior scrolling", ({ reducedMotion, behavior }) => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: reducedMotion }));
  render(<details><summary>Manage payments</summary><p>Payment history</p></details>);
  const summary = screen.getByText("Manage payments");
  const section = summary.closest("details")!;
  const scrollIntoView = vi.fn();
  section.scrollIntoView = scrollIntoView;
  const { result } = renderHook(useOrderActionAttention);

  result.current.revealTarget(section);

  expect(section).toHaveAttribute("open");
  expect(summary).toHaveFocus();
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior });
  expect(section).toHaveAttribute("data-action-highlight", "true");
  vi.advanceTimersByTime(1600);
  expect(section).not.toHaveAttribute("data-action-highlight");
  expect(summary).toHaveFocus();
});

test("restarts the highlight and clears it when the target changes or unmounts", () => {
  vi.useFakeTimers();
  render(<><section aria-label="Activity" /><section aria-label="Production checklist" /></>);
  const activity = screen.getByRole("region", { name: "Activity" });
  const production = screen.getByRole("region", { name: "Production checklist" });
  const { result, unmount } = renderHook(useOrderActionAttention);

  result.current.highlightTarget(activity);
  vi.advanceTimersByTime(1000);
  result.current.highlightTarget(activity);
  vi.advanceTimersByTime(600);
  expect(activity).toHaveAttribute("data-action-highlight", "true");

  result.current.highlightTarget(production);
  expect(activity).not.toHaveAttribute("data-action-highlight");
  expect(production).toHaveAttribute("data-action-highlight", "true");

  unmount();
  expect(production).not.toHaveAttribute("data-action-highlight");
});
