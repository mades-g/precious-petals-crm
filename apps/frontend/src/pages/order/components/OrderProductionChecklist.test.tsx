import { fireEvent, render, screen } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { describe, expect, it, vi } from "vitest";

import OrderProductionChecklist from "./OrderProductionChecklist";

const controls = [
  { id: "artwork", label: "Artwork complete" },
  { id: "mount", label: "Mount cut" },
  { id: "framing", label: "Framing complete" },
];

const checklist = (
  { mountCut = false, disabled = false, showFrames = true, onToggleMountCut = vi.fn() } = {},
) => {
  const checks = showFrames ? controls.map((control) => ({
    ...control,
    checked: control.id === "mount" && mountCut,
    disabled,
    onChange: control.id === "mount" ? onToggleMountCut : vi.fn(),
  })) : [
    { id: "paperweight", label: "Paperweight received", checked: false, disabled, onChange: vi.fn() },
  ];
  return <Theme><OrderProductionChecklist checks={checks} /></Theme>;
};

describe("production checklist", () => {
  it("places Mount cut between Artwork and Framing complete", () => {
    render(checklist());
    expect(screen.getAllByRole("checkbox").map((checkbox) => checkbox.id)).toEqual(
      controls.map(({ label }) => screen.getByRole("checkbox", { name: label }).id),
    );
  });

  it("shows saved values and supports toggling through the label", () => {
    const onToggleMountCut = vi.fn();
    const { rerender } = render(checklist({ onToggleMountCut }));
    fireEvent.click(screen.getByText("Mount cut"));
    expect(onToggleMountCut).toHaveBeenLastCalledWith(true);

    rerender(checklist({ mountCut: true, onToggleMountCut }));
    expect(screen.getByRole("checkbox", { name: "Mount cut" })).toBeChecked();
    expect(screen.getByText("1 of 3 complete")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Mount cut"));
    expect(onToggleMountCut).toHaveBeenLastCalledWith(false);
  });

  it("disables frame checkboxes while completion saves are pending", () => {
    const onToggleMountCut = vi.fn();
    render(checklist({ disabled: true, onToggleMountCut }));

    for (const checkbox of screen.getAllByRole("checkbox")) {
      expect(checkbox).toBeDisabled();
    }
    fireEvent.click(screen.getByText("Mount cut"));
    expect(onToggleMountCut).not.toHaveBeenCalled();
  });

  it("shows only the paperweight check when there are no frames", () => {
    render(checklist({ showFrames: false }));

    expect(screen.queryByRole("checkbox", { name: "Mount cut" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Paperweight received" })).toBeInTheDocument();
  });
});
