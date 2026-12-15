import { useRef, useState } from "react";
import { useHacklet, useRouterActions } from "hacklet/sdk/react";
import { CONTEXT } from "../data";
import type { Story } from "../model";
import { useData } from "../ui/data";
import { useToast } from "../ui/feedback";

type Choice = "Hide" | "Flag";

/** Decide once per tap. Re-read an inverse control on a new HN document before claiming success. */
export function Moderation({ story, close }: { story: Story; close(): void }) {
  const data = useData();
  const hacklet = useHacklet();
  const { status } = useRouterActions();
  const { show } = useToast();
  const [choice, choose] = useState<Choice | null>(null);
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const id = story.id;
  const act = async (action: Choice, undo = false) => {
    if (locked.current) return;
    const session = data.session.getSnapshot();
    if (!session.value || session.status !== "ready" || status().stale) {
      show({ text: "Refresh to check the signed-in account." });
      close();
      return;
    }
    locked.current = true;
    setPending(true);
    const account = session.value.name;
    const epoch = data.epoch.getSnapshot();
    const owns = () => {
      const live = data.session.getSnapshot();
      return data.epoch.getSnapshot() === epoch && live.status === "ready" && !!live.value && live.value.name === account;
    };
    const page = hacklet.context(CONTEXT);
    const generation = page.state.generation;
    const name = action === "Hide" ? "setHidden" : "setFlagged";
    const args = { account, id, undo };
    try {
      const result = await hacklet.actions.perform(account, name + ":" + id, !undo, owns, async receipt => {
        if (page.state.generation !== generation || page.state.loading) return "reject";
        const clicked = await page.invoke(name, { ...args, receipt });
        if ((clicked.outcome === "failed" || clicked.outcome === "cancelled") && !clicked.partial && !clicked.completedSteps) return "reject";
        if (!owns() || page.state.generation === generation || page.state.loading) return "unknown";
        const check = await page.invoke<{ inverse: boolean }>(name, { ...args, dryRun: true });
        return check.value?.inverse ? "confirm" : "unknown";
      }, value => value);
      if (!owns()) return;
      if (result.state === "reject") show({ text: "Couldn't apply that action. Refresh or open the story on HN." });
      else if (result.state === "unknown") show({
        text: action === "Hide" ? "Check Me › Hidden to verify this change." : "Check the flag on Hacker News before trying again.",
        action: result.checked ? { label: "I checked", run: result.checked } : undefined,
      });
      else show({
        text: action === "Flag" ? "Story flagged" : undo ? "Story restored" : "Story hidden",
        action: action === "Hide" && !undo ? { label: "Undo", run: () => owns() && act("Hide", true) } : undefined,
      });
    } catch { if (owns()) show({ text: "Check this story on HN before trying again." }); }
    finally {
      locked.current = false;
      setPending(false);
      close();
    }
  };

  if (choice) return <section className="confirm">
    <strong>{choice} this story on Hacker News?</strong>
    <p>{story.title}</p>
    <div className="row-buttons">
      <button type="button" className="button secondary" disabled={pending} onClick={() => choose(null)}>Cancel</button>
      <button type="button" className="button danger" disabled={pending} aria-busy={pending} onClick={() => void act(choice)}>
        {pending ? "Checking…" : choice}
      </button>
    </div>
  </section>;
  return <>
    {story.canHide && <button type="button" onClick={() => choose("Hide")}>
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M9 5a12 12 0 0 1 13 7l-3 4M5 6l-3 6q5 10 15 6M9 9a4 4 0 0 0 6 6" /></svg>Hide
    </button>}
    {story.canFlag && <button type="button" className="flag-story" onClick={() => choose("Flag")}>
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V3h13l-3 5 3 5H5" /></svg>Flag
    </button>}
  </>;
}
