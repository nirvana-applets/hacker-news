import { useLayoutEffect, useRef, type ReactNode, type TextareaHTMLAttributes } from "react";
import { ORIGIN, type TextPart } from "../model";
import { useOpenUrl } from "../ui/frame";
import { tap } from "../ui/press";

/** HN's formatted text. Links open through the route table; text is never parsed as HTML. */
export function RichText({ parts, onLink }: { parts: TextPart[]; onLink?: (url: string) => void }) {
  const open = useOpenUrl();
  const follow = onLink ?? open;
  return <div className="rich">{parts.map((part, index) => {
    let node: ReactNode = part.text;
    if (part.code) node = <code>{node}</code>;
    if (part.em) node = <em>{node}</em>;
    if (part.strong) node = <strong>{node}</strong>;
    if (part.href) {
      const href = part.href;
      node = <a href={href} onClick={event => { event.preventDefault(); follow(href); }}>{node}</a>;
    }
    return <span key={index}>{node}</span>;
  })}</div>;
}

/** HN's login page, which returns to `goto` (a path relative to the site root) after sign-in. */
export const loginUrl = (goto: string) => `${ORIGIN}/login?goto=${encodeURIComponent(goto)}`;

/** "3 hours ago" style metadata joined with separators, skipping unknown parts. */
export function Meta({ parts, className }: { parts: (ReactNode | null | false)[]; className?: string }) {
  const shown = parts.filter(Boolean);
  return <p className={className ? `meta ${className}` : "meta"}>{shown.map((part, index) => <span key={index}>{index > 0 && " · "}{part}</span>)}</p>;
}

/** A link inside metadata or text that opens through the route table. */
export function Link({ url, className, label, children }: { url: string; className?: string; label?: string; children: ReactNode }) {
  const open = useOpenUrl();
  return <a href={url} className={className} aria-label={label} {...tap(() => open(url))}>{children}</a>;
}

/**
 * A text area that grows with its text from its `rows`, so it never shows a scroll bar inside the
 * screen's own scrolling, nor the browser's resize grip.
 */
export function GrowingTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [props.value]);
  return <textarea ref={area} {...props} />;
}

/** A count HN writes as bare digits ("1497"), with the reader's thousands separator; other text stays. */
export const formatCount = (value: string) => (/^\d+$/.test(value) ? Number(value).toLocaleString() : value);
