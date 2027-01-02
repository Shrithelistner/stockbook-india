function isNumberBox(target: unknown): target is HTMLInputElement {
  return target instanceof HTMLInputElement && target.type === "number";
}

/**
 * Browsers change the number in a selected number box when the mouse wheel turns over it, or when
 * the up/down arrow keys are pressed. That silently altered typed amounts while scrolling.
 * Covers every number box in the app, including ones added later. Returns the clean-up.
 */
export function guardNumberBoxes(doc: Document = document) {
  // Leaving the box (rather than cancelling the wheel) lets the page scroll as usual.
  const onWheel = () => {
    if (isNumberBox(doc.activeElement)) doc.activeElement.blur();
  };
  // A box that starts at 0 is replaced by what you type, so 25 never becomes 250 or 025.
  const onClick = (event: MouseEvent) => {
    if (isNumberBox(event.target) && event.target.value === "0") event.target.select();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && isNumberBox(event.target))
      event.preventDefault();
  };
  doc.addEventListener("wheel", onWheel, { capture: true, passive: true });
  doc.addEventListener("keydown", onKeyDown, { capture: true });
  doc.addEventListener("click", onClick);
  return () => {
    doc.removeEventListener("wheel", onWheel, { capture: true });
    doc.removeEventListener("keydown", onKeyDown, { capture: true });
    doc.removeEventListener("click", onClick);
  };
}
