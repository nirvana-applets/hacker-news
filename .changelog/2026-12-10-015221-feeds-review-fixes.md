# Review fixes for the feed architecture

- Goal: Fix what a review of the feed architecture (HN1 and HN2) found, and bring the records up to the architecture as built (work package HN3).
- Changes: HN's sign-in form is found by its fields. A thread publishes only the comments that fit one publish, and Read N more scrolls to the comment after the last one shown. `sendPost` returns `primary` to its page, stops at once on HN's login form, and returns HN's refusal; Post keeps the draft after an unknown outcome and reopens after sign-in. An account change closes the stores and forgets kept pages. Me shows an error with Retry. `ready.item` accepts HN's bare "No such" page. Only Home's first pages persist. The search fallback observer stops after a response. The shipped page module moves to `src/page/module.ts`; `src/page.ts` serves the tests. The unused `results` reader is gone.
- Decisions: decision-0024 to decision-0029.
- Verification: `build`, `check` (no warnings), `typecheck` and 13 tests pass; the test fixture for HN's bare login page changed with HN's form. Not run on a device.
