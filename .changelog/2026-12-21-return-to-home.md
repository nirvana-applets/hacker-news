# Return to the selected Home feed

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Back from a root tab goes to the last Home feed. Repeated taps scroll Home, Me or Saved to the top or focus Search. A custom date range starts from the previous local dates, including the inclusive end. Saved shows assigned folder names or Unfiled.

A five-minute memory preview covers public story feeds marked publicView by the page module. Returning to a feed can draw up to 60 projected headlines while the real page loads. The preview has no action fields. Private and personalized lists are excluded. Verified accounts clear earlier public projections. This is partial coverage of warm navigation, not a snapshot of discussions.

The API 37 fixture checks Back from all tabs, exclusion of personalized order and removal of vote controls. All five Android cases, lint and 31 source tests passed.
