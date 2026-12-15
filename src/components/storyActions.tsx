import { useEffect, useRef, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { SheetHost, useHacklet, useLongPress, useScreenActive } from "hacklet/sdk/react";
import { useToast } from "../ui/feedback";

export function useShareLink() {
  const hacklet = useHacklet();
  const { show } = useToast();
  return async (title: string, url: string) => {
    try { await hacklet.share({ title, url }); }
    catch { show({ text: "Couldn't share this link. Try copying it instead." }); }
  };
}

/** WebView may expose the clipboard API but deny writes. Keep the selection fallback synchronous. */
export async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.readOnly = true;
    field.value = url;
    field.className = "visually-hidden";
    document.body.append(field);
    try {
      field.select();
      return document.execCommand("copy");
    } catch { return false; }
    finally { field.remove(); }
  }
}

/** Render above the tab bar, outside the scroll container and its pull gesture. */
export function StorySheet({ children, close, label = "Story actions" }: { children: React.ReactNode; close(): void; label?: string }) {
  const hacklet = useHacklet();
  const active = useScreenActive();
  useEffect(() => {
    if (!active) { close(); return; }
    return hacklet.onBack(() => { close(); return true; });
  }, [active, hacklet, close]);
  return active ? createPortal(<SheetHost label={label} className="story-sheet" onClose={close}>
    <div className="story-sheet-body">{children}</div>
  </SheetHost>, document.body) : null;
}

const TRIGGER = 76;

/** The browser owns vertical motion. Only a deliberate sideways drag arms a shortcut. */
export function useStoryGestures(id: string, menu: () => void, vote: (() => void) | null, save: () => void) {
  const drag = useRef<{ x: number; y: number; delta: number } | null>(null);
  const swiped = useRef(false);
  const hold = useLongPress(element => {
    drag.current = null;
    if (!element.closest("[inert]")) menu();
  }, true, id);
  const cancel = (event: PointerEvent<HTMLElement>) => {
    hold.onPointerCancel();
    drag.current = null;
    delete event.currentTarget.dataset.swipe;
    event.currentTarget.style.removeProperty("--offset");
  };
  return {
    ...hold,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary) return cancel(event);
      swiped.current = false;
      hold.onPointerDown(event);
      if (event.pointerType === "touch") drag.current = { x: event.clientX, y: event.clientY, delta: 0 };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      hold.onPointerMove(event);
      const start = drag.current;
      if (!start || !event.isPrimary) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (Math.hypot(x, y) < 10 && !start.delta) return;
      if (Math.abs(y) * 1.5 >= Math.abs(x) || (x > 0 && !vote)) return cancel(event);
      swiped.current = true;
      start.delta = x;
      event.currentTarget.dataset.swipe = x < 0 ? "save" : "vote";
      event.currentTarget.style.setProperty("--offset", Math.sign(x) * Math.min(Math.abs(x), TRIGGER) + "px");
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const delta = drag.current?.delta ?? 0;
      cancel(event);
      if (event.currentTarget.closest("[inert]")) return;
      if (delta >= TRIGGER) vote?.();
      if (delta <= -TRIGGER) save();
    },
    onClickCapture(event: React.MouseEvent<HTMLElement>) {
      if (swiped.current && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      } else hold.onClickCapture(event);
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onPointerLeave: cancel,
  };
}

export const shortAge = (age: string | null) =>
  age?.replace(/^(\d+) (minute|hour|day)s?(?: ago)?$/, (_, count, unit) => count + unit[0]);
