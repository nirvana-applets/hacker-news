# Launcher icon without the gradient frame

- Goal: drop the ember gradient frame the developer found odd from the applet's icon.
- Changes: [assets/icon.png](../assets/icon.png) is now the site's favicon tile filling the whole square, cut from the previous art with the frame, rounded corners and shadow removed; spec and decision-0035 updated.
- Decisions: decision-0035, superseding decision-0023.
- Verification: the art checked by eye at full size; `check` and `build` pass; the Genesis applet grid checked on the phone after install.
