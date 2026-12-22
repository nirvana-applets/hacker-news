# Identify the reference build

- Goal. Keep the web comparison reproducible when the platform stops opening the previous bundle format.
- Changes. The current specification identifies both 0.6.1 artifacts, the original platform revision and the kit version. It keeps outstanding checks visible.
- Decisions. Use the shipped bundle for the comparison because it is the one observed in Moksha Dev. Use sequential temporary installations to keep the same Android configuration. Never replace existing user data.
- Verification. Compared the parsed release and lockfile build. Only the build timestamp differed. No new screen or account checks are claimed. Visual comparison and controlled interaction checks remain pending.
