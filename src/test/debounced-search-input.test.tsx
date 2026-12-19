import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DebouncedSearchInput } from "@/components/debounced-search-input";

describe("DebouncedSearchInput", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("commits once after typing pauses, not on every keystroke", () => {
    const onCommit = vi.fn();
    render(<DebouncedSearchInput aria-label="search" value="" onCommit={onCommit} />);
    const input = screen.getByLabelText("search");
    fireEvent.change(input, { target: { value: "m" } });
    fireEvent.change(input, { target: { value: "ma" } });
    fireEvent.change(input, { target: { value: "maala" } });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("maala");
  });

  it("follows outside value changes without committing them back", () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <DebouncedSearchInput aria-label="search" value="beads" onCommit={onCommit} />,
    );
    rerender(<DebouncedSearchInput aria-label="search" value="" onCommit={onCommit} />);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByLabelText("search")).toHaveValue("");
    expect(onCommit).not.toHaveBeenCalled();
  });
});
