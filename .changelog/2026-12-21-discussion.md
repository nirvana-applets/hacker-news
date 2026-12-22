# Discussions and profiles

- Added native item, thread, profile and information readers, formatted comment text, branch folding and a bounded scroll history. Recovery offers a fresh session after terminal failure.
- A discussion with more than 800 comments exposed an out-of-order batch. The embedded reader now receives the record order with each part. The 180-record Android fixture failed before that change and passed afterwards. The original live discussion rendered and scrolled on the assigned emulator.
- The Dev app built with lint warnings about the original icon, backup policy and Uri parsing. Verified Back, branch collapse and expand, and profile to Posts. Remaining checks include every paging boundary, direct information routes, article handoff, reading options, accessibility, writes and the visual comparison.
