import { useEffect, useState } from "react";
import { extendUnlock, isUnlocked, UNLOCK_EVENT } from "@/lib/stockbook-pin";

/**
 * True while the owner PIN is unlocked on this device. Using the page keeps it open; 5 minutes
 * without use locks it again.
 */
export function useOwnerUnlocked() {
  const [unlocked, setUnlocked] = useState(() => isUnlocked());
  useEffect(() => {
    const read = () => setUnlocked(isUnlocked());
    window.addEventListener(UNLOCK_EVENT, read);
    return () => window.removeEventListener(UNLOCK_EVENT, read);
  }, []);
  useEffect(() => {
    if (!unlocked) return;
    // An unlock that has already run out must not be brought back by the next tap.
    const bump = () => (isUnlocked() ? extendUnlock() : setUnlocked(false));
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => setUnlocked(isUnlocked()), 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
    };
  }, [unlocked]);
  return unlocked;
}
