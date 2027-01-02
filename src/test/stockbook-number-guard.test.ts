import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardNumberBoxes } from "@/lib/stockbook-number-guard";

describe("number boxes while scrolling", () => {
  let stop: () => void;
  const add = (type: string) => {
    const input = document.createElement("input");
    input.type = type;
    document.body.append(input);
    input.focus();
    return input;
  };
  const press = (input: HTMLInputElement, key: string) =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

  beforeEach(() => {
    stop = guardNumberBoxes();
  });
  afterEach(() => {
    stop();
    document.body.replaceChildren();
  });

  it("leaves a number box when the wheel turns, without blocking the scroll", () => {
    const input = add("number");
    const wheel = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
    input.dispatchEvent(wheel);
    expect(document.activeElement).not.toBe(input);
    expect(wheel.defaultPrevented).toBe(false);
  });

  it("ignores up/down arrows in a number box but allows other keys", () => {
    const input = add("number");
    expect(press(input, "ArrowUp")).toBe(false);
    expect(press(input, "ArrowDown")).toBe(false);
    expect(press(input, "ArrowLeft")).toBe(true);
    expect(press(input, "5")).toBe(true);
  });

  it("does not touch text boxes", () => {
    const input = add("text");
    input.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    expect(document.activeElement).toBe(input);
    expect(press(input, "ArrowDown")).toBe(true);
  });

  it("selects a 0 when clicked, so typing replaces it, but leaves other amounts alone", () => {
    const input = add("number");
    const select = vi.spyOn(input, "select");
    input.value = "25";
    input.click();
    expect(select).not.toHaveBeenCalled();
    input.value = "0";
    input.click();
    expect(select).toHaveBeenCalledOnce();
  });
});
