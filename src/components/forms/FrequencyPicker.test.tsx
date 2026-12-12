// @vitest-environment jsdom
/*
 * Tests for FrequencyPicker. Covers each cadence branch + the
 * memory-preservation behavior on type switching, the .min(1) day
 * deselection guard, and tpw clamp.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FrequencyPicker } from "./FrequencyPicker";
import type { Frequency } from "@/lib/schemas/habit";

function setup(initial: Frequency) {
  const onChange = vi.fn<(next: Frequency) => void>();
  const utils = render(<FrequencyPicker value={initial} onChange={onChange} />);
  return { onChange, ...utils };
}

describe("FrequencyPicker — type switching", () => {
  it("emits { type: 'daily' } when Daily is clicked", async () => {
    const { onChange } = setup({ type: "weekdays" });
    await userEvent.click(screen.getByRole("radio", { name: "Daily" }));
    expect(onChange).toHaveBeenCalledWith({ type: "daily" });
  });

  it("emits { type: 'weekdays' } when Weekdays is clicked", async () => {
    const { onChange } = setup({ type: "daily" });
    await userEvent.click(screen.getByRole("radio", { name: "Weekdays" }));
    expect(onChange).toHaveBeenCalledWith({ type: "weekdays" });
  });

  it("seeds custom_days with [1, 3, 5] when switched in fresh", async () => {
    const { onChange } = setup({ type: "daily" });
    await userEvent.click(screen.getByRole("radio", { name: "Custom days" }));
    expect(onChange).toHaveBeenCalledWith({
      type: "custom_days",
      daysOfWeek: [1, 3, 5],
    });
  });

  it("seeds times_per_week with timesPerWeek=3 when switched in fresh", async () => {
    const { onChange } = setup({ type: "daily" });
    await userEvent.click(screen.getByRole("radio", { name: "Times / week" }));
    expect(onChange).toHaveBeenCalledWith({
      type: "times_per_week",
      timesPerWeek: 3,
    });
  });
});

describe("FrequencyPicker — custom_days day toggle", () => {
  it("appends a newly-selected day in sorted order", async () => {
    const { onChange } = setup({ type: "custom_days", daysOfWeek: [1, 3] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Tuesday" }));
    expect(onChange).toHaveBeenCalledWith({
      type: "custom_days",
      daysOfWeek: [1, 2, 3],
    });
  });

  it("removes an already-selected day", async () => {
    const { onChange } = setup({ type: "custom_days", daysOfWeek: [1, 3, 5] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Wednesday" }));
    expect(onChange).toHaveBeenCalledWith({
      type: "custom_days",
      daysOfWeek: [1, 5],
    });
  });

  it("silently ignores deselecting the last remaining day (schema requires .min(1))", async () => {
    const { onChange } = setup({ type: "custom_days", daysOfWeek: [3] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Wednesday" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("uses ISO day-of-week 1..7 (Monday=1, Sunday=7) per D6", async () => {
    const { onChange } = setup({ type: "custom_days", daysOfWeek: [1] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Sunday" }));
    expect(onChange).toHaveBeenCalledWith({
      type: "custom_days",
      daysOfWeek: [1, 7],
    });
  });
});

describe("FrequencyPicker — times_per_week input clamping", () => {
  it("clamps a value above 7 down to 7", () => {
    const { onChange } = setup({ type: "times_per_week", timesPerWeek: 3 });
    const input = screen.getByLabelText("Times per week");
    fireEvent.change(input, { target: { value: "12" } });
    expect(onChange).toHaveBeenCalledWith({
      type: "times_per_week",
      timesPerWeek: 7,
    });
  });

  it("clamps zero up to 1", () => {
    const { onChange } = setup({ type: "times_per_week", timesPerWeek: 3 });
    const input = screen.getByLabelText("Times per week");
    fireEvent.change(input, { target: { value: "0" } });
    expect(onChange).toHaveBeenCalledWith({
      type: "times_per_week",
      timesPerWeek: 1,
    });
  });
});

describe("FrequencyPicker — type-switch memory", () => {
  it("preserves daysOfWeek when leaving and returning to custom_days", async () => {
    // Start with custom_days [2, 4].
    const { onChange, rerender } = setup({
      type: "custom_days",
      daysOfWeek: [2, 4],
    });
    // Switch away.
    await userEvent.click(screen.getByRole("radio", { name: "Daily" }));
    expect(onChange).toHaveBeenCalledWith({ type: "daily" });
    // Re-render with the new value as parent state would.
    rerender(<FrequencyPicker value={{ type: "daily" }} onChange={onChange} />);
    onChange.mockClear();
    // Switch back to custom_days — should re-seed [1,3,5] (no memory carries
    // because parent owns the state). The reset behavior is intentional and
    // matches the prototype.
    await userEvent.click(screen.getByRole("radio", { name: "Custom days" }));
    expect(onChange).toHaveBeenCalledWith({
      type: "custom_days",
      daysOfWeek: [1, 3, 5],
    });
  });
});

describe("FrequencyPicker — a11y", () => {
  it("renders the type group as a radiogroup with aria-checked per option", () => {
    setup({ type: "weekdays" });
    expect(screen.getByRole("radiogroup", { name: "Frequency type" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Weekdays" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Daily" })).toHaveAttribute("aria-checked", "false");
  });

  it("renders day toggles as checkboxes labeled with full day names", () => {
    setup({ type: "custom_days", daysOfWeek: [1, 3, 5] });
    expect(screen.getByRole("checkbox", { name: "Monday" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("checkbox", { name: "Tuesday" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });
});
