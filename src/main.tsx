import { connect } from "@nirvanacp/sdk";
import { createRouter } from "@nirvanacp/sdk/router";
import { isTabRoot } from "./app";
import { createAppData } from "./data/index";
import { decide } from "./data/presentation";
import { OVERLAY_SCREENS, ROUTES, signInUrl } from "./routes";
import { renderReact } from "./view/react";
import "./theme.css";

/**
 * Starts the applet: the router decides what shows, the data layer holds what the page module
 * publishes, and the renderer draws from both. Each part is closed when Genesis retires the document.
 */
async function start() {
  const genesis = await connect();
  const router = createRouter(genesis, {
    routes: ROUTES,
    screens: OVERLAY_SCREENS,
    account: { signedIn: { reader: "account" }, signInUrl },
    decide,
  });
  // A screen with no history behind it, a discussion Genesis restored after the app was closed
  // say, is not left with Back: Back opens the feed it came from, as Back inside the app does.
  // Only a tab root leaves. (Handlers run newest first, so this one answers before the router's.)
  genesis.onBack(() => {
    const { state } = router;
    const context = state.contexts[state.active];
    const screen = router.screen();
    if (state.leaveGuard || state.overlay.length > 0 || !context || context.canGoBack || !screen || screen.overlay) return false;
    if (isTabRoot(screen, context.url, 0)) return false;
    router.back();
    // Already on its start page, nothing changed: the router's own handler leaves.
    return router.state !== state;
  });
  const data = createAppData(genesis);
  const container = document.getElementById("root") ?? document.body.appendChild(document.createElement("div"));
  const unmount = renderReact(container, { genesis, router, data });
  genesis.onRetired(() => {
    unmount();
    data.close();
    router.destroy();
  });
}

void start();
