# redraw the screens, add motion and show websites above the applet

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Every screen now uses one set of controls, spacing and type from `Kit.kt`, in all four themes. Moving between pages slides, switching tabs fades and controls respond to touch. Loading screens show dimmed bars in the layout of the content they stand for. Going back shows the earlier page at its position at once.

Links, sign-in, forms and review open above the applet, which lowers into a sheet. The page appears once it has painted. Reaching the end of sign-in returns to the applet. Swiping a story saves it at once, and a saved story can be removed from its row with Undo. A replied or submitted form still needs review on the website. Tapping the tab already open scrolls to the top; it used to close the app. No command, guard or evidence rule changed.

This needs the platform release that adds `showWebsite` with a sheet, `openLink` and `Pages`. See decisions 0058 to 0062.
