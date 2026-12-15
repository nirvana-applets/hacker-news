import { useSettings } from "../settings";
import { PageScroller, ScreenHead } from "../ui/frame";
import { Icon } from "../ui/icons";
import { SOLARIZED_MODES, THEMES, type ThemeId } from "../ui/themes";

/**
 * Settings, opened from Me: the theme. It has no website page and loads nothing, so it shows at
 * once. A choice applies to the whole applet on the tap, with no Save button; a failed write puts
 * the previous theme back with a toast (`useSettings`).
 */
export function SettingsScreen() {
  const [settings, save] = useSettings();
  const chosen = THEMES.find(theme => theme.id === settings.theme) ?? THEMES[0];
  return <>
    <ScreenHead title="Settings" />
    <PageScroller busy={false} pull={false}>
      <p className="eyebrow" id="theme-label">Theme</p>
      <div className="theme-cards" role="radiogroup" aria-labelledby="theme-label">
        {THEMES.map(theme => {
          const checked = theme.id === settings.theme;
          return <button type="button" key={theme.id} className="theme-card" role="radio" aria-checked={checked}
            onClick={() => { if (!checked) void save({ ...settings, theme: theme.id }); }}>
            <span className="theme-swatch" aria-hidden="true">
              {/* Solarized: the dark face under the light one, which keeps the upper left half. */}
              {[...theme.faces].reverse().map((face, index) => <Face key={face} id={face} upper={index > 0} />)}
            </span>
            <span className="theme-name">{theme.name}{checked && <Icon name="check" />}</span>
          </button>;
        })}
      </div>
      <p className="meta theme-note">{chosen.note}</p>
      {(settings.theme === "solarized" || settings.theme === "paper") && <>
        <div className="segmented" role="radiogroup" aria-label="Appearance">
          {SOLARIZED_MODES.map(mode => {
            const checked = mode.id === settings.solarized;
            return <button type="button" key={mode.id} className="segment" role="radio" aria-checked={checked}
              onClick={() => { if (!checked) void save({ ...settings, solarized: mode.id }); }}>{mode.name}</button>;
          })}
        </div>
        <p className="meta theme-note">Auto follows your phone's light and dark mode.</p>
      </>}
      <p className="eyebrow">Reading size</p>
      <div className="segmented" role="radiogroup" aria-label="Reading size">
        {(["small", "default", "large"] as const).map(size =>
          <button type="button" className="segment" key={size} role="radio" aria-checked={settings.textSize === size}
            onClick={() => void save({ ...settings, textSize: size })}>{size[0].toUpperCase() + size.slice(1)}</button>)}
      </div>
    </PageScroller>
  </>;
}

/** A theme's face, drawn from its own tokens: the canvas, an accent dot and a card with two lines of ink. */
function Face({ id, upper }: { id: ThemeId; upper: boolean }) {
  return <span className={`theme-face${upper ? " upper" : ""}`} data-theme={id}>
    <span className="face-dot" />
    <span className="face-card"><span className="face-ink" /><span className="face-ink short" /></span>
  </span>;
}
