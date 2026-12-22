# Make explicit Reader exits consistent

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Comments, Back, the unavailable-post return and same-page comment links clear the current reading offset. A fresh Read starts at the top. Temporary navigation still restores the previous offset. Reader owns these transitions so buttons cannot bypass the reset.

All 31 source tests, lint and five API 37 tests passed. The interaction fixture checks a nonzero offset across temporary navigation, a fresh Read and a comment jump. The Samsung still has the preceding build.
