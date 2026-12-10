import type { ReactNode } from "react";
import { useRouter } from "@nirvanacp/sdk/react";
import { Notice } from "../ui/states";

/** A confirmed empty page: what it means and a Refresh, since HN lists change. */
export function EmptyNotice({ title, children }: { title: string; children?: ReactNode }) {
  const { reload } = useRouter();
  return <Notice title={title}>
    {children}
    <div className="row-buttons"><button type="button" className="button secondary" onClick={() => reload()}>Refresh</button></div>
  </Notice>;
}

/**
 * A problem shown above content that stays: a failed refresh, rows that could not be read. With
 * `onRetry` it carries a Retry button, so a failed refresh never leaves only the icon to try again.
 */
export function InlineError({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  if (!onRetry) return <p className="inline-error" role="alert">{children}</p>;
  return <div className="inline-error with-action" role="alert">
    <span>{children}</span>
    <button type="button" className="text-button" onClick={onRetry}>Retry</button>
  </div>;
}
