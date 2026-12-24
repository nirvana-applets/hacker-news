import type { Story } from "../model.ts";

/** How many stories the table keeps; the least recently seen goes first. */
const KNOWN_MAX = 500;

const stories = new Map<string, Story>();

/**
 * The stories the applet has drawn, by id: every story list fills it, and a row fills it again
 * when it is pressed. A discussion opened from a list draws the story's head from here on its
 * first frame, before HN's page answers. It lives in memory only, never in storage.
 */
export function rememberStory(story: Story) {
  stories.delete(story.id);
  stories.set(story.id, story);
  while (stories.size > KNOWN_MAX) stories.delete(stories.keys().next().value!);
}

export function rememberStories(list: readonly Story[]) {
  for (const story of list) rememberStory(story);
}

/** The story last seen with this id, or undefined. */
export const knownStory = (id: string | null | undefined): Story | undefined => (id ? stories.get(id) : undefined);

/** Forgets every story, as when HN shows another account, whose votes the rows carry. */
export const forgetStories = () => stories.clear();
