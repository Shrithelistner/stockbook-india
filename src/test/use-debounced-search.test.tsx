import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDebouncedSearchText, useDebouncedValue } from "@/hooks/use-debounced-search";

describe("useDebouncedSearchText", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("commits only once, after the user pauses typing", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDebouncedSearchText("", commit, 300));

    act(() => result.current[1]("m"));
    act(() => vi.advanceTimersByTime(200));
    act(() => result.current[1]("ma"));
    act(() => vi.advanceTimersByTime(200));
    act(() => result.current[1]("maa"));
    expect(commit).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(300));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith("maa");
  });

  it("keeps what the user is typing while an earlier commit is still catching up", () => {
    const commit = vi.fn();
    const { result, rerender } = renderHook(
      ({ external }) => useDebouncedSearchText(external, commit, 300),
      { initialProps: { external: "" } },
    );

    act(() => result.current[1]("ab"));
    act(() => vi.advanceTimersByTime(300));
    expect(commit).toHaveBeenCalledWith("ab");

    // The user keeps typing before the URL has updated...
    act(() => result.current[1]("abc"));
    // ...then the committed value arrives.
    rerender({ external: "ab" });
    expect(result.current[0]).toBe("abc");
  });

  it("follows the committed value when it is cleared from elsewhere", () => {
    const commit = vi.fn();
    const { result, rerender } = renderHook(
      ({ external }) => useDebouncedSearchText(external, commit, 300),
      { initialProps: { external: "beads" } },
    );
    expect(result.current[0]).toBe("beads");

    rerender({ external: "" });
    expect(result.current[0]).toBe("");
    act(() => vi.advanceTimersByTime(500));
    expect(commit).not.toHaveBeenCalled();
  });
});

describe("useDebouncedValue", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("returns the latest value only after it stops changing", () => {
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 300), {
      initialProps: { value: "a" },
    });
    rerender({ value: "ab" });
    rerender({ value: "abc" });
    expect(result.current).toBe("a");
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBe("abc");
  });
});
