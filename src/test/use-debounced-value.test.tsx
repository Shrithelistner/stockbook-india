import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { SearchInput } from "@/components/search-input";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useDebouncedValue", () => {
  it("waits for typing to pause before updating", () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 300), {
      initialProps: { v: "" },
    });
    rerender({ v: "m" });
    rerender({ v: "mo" });
    rerender({ v: "mot" });
    act(() => vi.advanceTimersByTime(299));
    expect(result.current).toBe("");
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe("mot");
  });
});

describe("SearchInput", () => {
  it("commits once per pause, not per keystroke", () => {
    const onCommit = vi.fn();
    render(<SearchInput aria-label="search" value="" onCommit={onCommit} />);
    const box = screen.getByLabelText("search");
    for (const text of ["g", "gh", "gha", "ghan"])
      fireEvent.change(box, { target: { value: text } });
    expect(box).toHaveValue("ghan");
    expect(onCommit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("ghan");
  });

  it("follows outside changes such as clearing filters", () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <SearchInput aria-label="search" value="moti" onCommit={onCommit} />,
    );
    rerender(<SearchInput aria-label="search" value="" onCommit={onCommit} />);
    expect(screen.getByLabelText("search")).toHaveValue("");
    act(() => vi.advanceTimersByTime(300));
    expect(onCommit).not.toHaveBeenCalled();
  });
});
