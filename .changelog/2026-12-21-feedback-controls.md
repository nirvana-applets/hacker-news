# Feedback and controls

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

User-initiated commands keep busy feedback visible for at least 800 ms. Automatic receipt checks have no added delay. Revoking the account cancels feedback immediately. Action outcomes and retry errors use polite accessibility announcements. Confirmation and bookmark actions wrap, and the story menu target is 48 dp wide. A delayed prefix search now checks whether the keyboard already submitted that query. Try again uses the existing refresh policy to keep public content visible.

The account fixture intermittently timed out after draft return and on the first feed. The test now lets an intercepted setup page finish before navigating to the controlled feed. It reports only status flags and a navigation count if a wait expires. A standalone run of all five cases passed. The earlier timeouts do not establish a production failure or a definitive cause.

The draft timeout recurred once after the setup change. A diagnostic update added fixed SDK failure categories and lifecycle flags. Both the five-test suite and the full verification workflow then passed, including all 31 source checks and Android lint. Keep monitoring the intermittent failure.
