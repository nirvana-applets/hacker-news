import { useShareLink } from "./storyActions";

export function ShareButton({ title, url }: { title: string; url: string }) {
  const share = useShareLink();
  return <button type="button" className="icon-button" aria-label="Share" onClick={() => void share(title, url)}>
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m-4 4 4-4 4 4M5 13v7h14v-7" /></svg>
  </button>;
}
