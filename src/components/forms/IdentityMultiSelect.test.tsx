// @vitest-environment jsdom
/*
 * Tests for IdentityMultiSelect. Covers selection toggling, primary
 * marker on the first selected, empty-list short-circuit, and a11y
 * attributes.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { IdentityMultiSelect } from "./IdentityMultiSelect";

const IDENTITIES = [
  { id: "id_a", name: "The person who moves" },
  { id: "id_b", name: "The student" },
  { id: "id_c", name: "The friend" },
];

describe("IdentityMultiSelect — selection toggle", () => {
  it("appends a newly-selected id to the end of the array", async () => {
    const onChange = vi.fn<(next: string[]) => void>();
    render(<IdentityMultiSelect identities={IDENTITIES} value={["id_a"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /the student/i }));
    expect(onChange).toHaveBeenCalledWith(["id_a", "id_b"]);
  });

  it("removes an already-selected id while preserving the order of the remainder", async () => {
    const onChange = vi.fn<(next: string[]) => void>();
    render(
      <IdentityMultiSelect
        identities={IDENTITIES}
        value={["id_a", "id_b", "id_c"]}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /the student/i }));
    expect(onChange).toHaveBeenCalledWith(["id_a", "id_c"]);
  });
});

describe("IdentityMultiSelect — primary indicator", () => {
  it("marks only the first item in `value` as primary", () => {
    render(
      <IdentityMultiSelect identities={IDENTITIES} value={["id_b", "id_a"]} onChange={() => {}} />,
    );
    // The aria-label distinguishes primary vs non-primary.
    expect(
      screen.getByRole("checkbox", { name: "The student (primary identity)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "The person who moves" })).toBeInTheDocument();
  });

  it("renders no primary marker when nothing is selected", () => {
    render(<IdentityMultiSelect identities={IDENTITIES} value={[]} onChange={() => {}} />);
    expect(screen.queryByText("PRIMARY")).not.toBeInTheDocument();
  });
});

describe("IdentityMultiSelect — empty list", () => {
  it("renders nothing when there are no identities", () => {
    const { container } = render(
      <IdentityMultiSelect identities={[]} value={[]} onChange={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("IdentityMultiSelect — a11y", () => {
  it("renders chips as checkboxes inside a labeled group", () => {
    render(<IdentityMultiSelect identities={IDENTITIES} value={["id_a"]} onChange={() => {}} />);
    expect(
      screen.getByRole("group", { name: "Identities served by this habit" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "The person who moves (primary identity)" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "The student" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });
});
