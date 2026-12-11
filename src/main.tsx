import { connect } from "@nirvanacp/sdk";
import { createRouter } from "@nirvanacp/sdk/router";
import { createAppData } from "./data/index";
import { decide } from "./data/presentation";
import { OVERLAY_SCREENS, ROUTES, signInUrl } from "./routes";
import { applyStoredTheme } from "./ui/themes";
import { renderReact } from "./view/react";
import "./theme.css";

// The person's theme from the browser copy, before Hacklet connects and before React mounts, so
// the first frame is already in it. The stored settings confirm or correct it once read.
applyStoredTheme();

/**
 * Starts the applet: the router decides what shows, the data layer holds what the page module
 * publishes, and the renderer draws from both. Each part is closed when Hacklet retires the document.
 */
async function start() {
  const hacklet = await connect();
  const router = createRouter(hacklet, {
    routes: ROUTES,
    screens: OVERLAY_SCREENS,
    account: { signedIn: { reader: "account" }, signInUrl },
    decide,
  });
  const data = createAppData(hacklet);
  const container = document.getElementById("root") ?? document.body.appendChild(document.createElement("div"));
  const unmount = renderReact(container, { hacklet, router, data });
  hacklet.onRetired(() => {
    unmount();
    data.close();
    router.destroy();
  });
}

void start();
