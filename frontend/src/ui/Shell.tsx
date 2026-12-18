import { NavLink, Outlet, Link } from "react-router-dom";
import { useAsOf } from "../state/asof";
import { useAuth } from "../state/auth";
import { useTheme } from "../state/theme";
import { useBrief } from "../api/hooks";
import { AsOfSwitcher } from "./AsOfSwitcher";
import { Icon } from "./Icons";
import { Palette } from "./Palette";

const LINKS = [
  { to: "/", label: "Monday brief", icon: Icon.Brief, end: true },
  { to: "/suppliers", label: "Suppliers", icon: Icon.Truck },
  { to: "/lots", label: "Next lot", icon: Icon.Box },
  { to: "/humidity", label: "Humidity", icon: Icon.Drop },
  { to: "/orders", label: "Orders and revenue", icon: Icon.Chart },
  { to: "/whatif", label: "What if", icon: Icon.Sliders },
  { to: "/issues", label: "Issues", icon: Icon.Flag },
  { to: "/activity", label: "Activity", icon: Icon.Clock },
  { to: "/production", label: "Production errors", icon: Icon.Pulse },
  { to: "/api", label: "API", icon: Icon.Code },
];

export function Shell() {
  const { asOf, to } = useAsOf();
  const [theme, setTheme] = useTheme();
  const { enabled, user, signOut } = useAuth();
  const brief = useBrief(asOf);
  const openIssues = brief.data?.issues.open ?? 0;
  const dark = theme === "dark" || (theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side">
        <Link to={to("/")} className="brand" aria-label="RushDesk home">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><g transform="rotate(-7 16 17)"><path d="M10.5 2h11l5.5 5.5V28a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 5 28V7.5L10.5 2Z" fill="#FFC629"/><circle cx="16" cy="8" r="2.1" fill="#0F1E2E"/><path d="M0 0v-12h7.2c2.9 0 4.6 1.5 4.6 3.9 0 1.9-1.1 3.2-3 3.7L12.5 0H9.3L5.7-4.2H3V0H0Zm3-6.6h4c1.3 0 2-.5 2-1.5s-.7-1.5-2-1.5H3v3Z" transform="translate(10.2 25.4) scale(1.12)" fill="#0F1E2E"/></g></svg>
          <span className="brand-name">RushDesk<span className="brand-sub">CrunchCo warehouse</span></span>
        </Link>
        <nav className="nav" aria-label="Main">
          {LINKS.map(({ to: path, label, icon: Ico, end }) => (
            <NavLink key={path} to={to(path)} end={end}>
              <Ico />
              {label}
              {path === "/issues" && openIssues > 0 && <span className="badge" aria-label={`${openIssues} open`}>{openIssues}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <button className="btn btn-sm" onClick={() => window.dispatchEvent(new Event("rushdesk:palette"))}>
            <Icon.Search /> Search <span className="kbd">Ctrl K</span>
          </button>
          <button className="btn btn-sm" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "Switch to the light theme" : "Switch to the dark theme"}>
            {dark ? <Icon.Sun /> : <Icon.Moon />} {dark ? "Light" : "Dark"} theme
          </button>
          {enabled && user && (
            <div className="who-am-i" data-testid="signed-in">
              <span>Signed in as <strong>{user.name}</strong>{user.role === "viewer" ? ", read only" : ""}</span>
              <button className="btn btn-sm" onClick={signOut}>Sign out</button>
            </div>
          )}
          <span>Built on InterSystems Supply Chain Orchestrator</span>
        </div>
      </aside>
      <div>
        <nav className="mobile-nav" aria-label="Main (mobile)">
          {LINKS.map(({ to: path, label, end }) => (
            <NavLink key={path} to={to(path)} end={end}>{label}</NavLink>
          ))}
        </nav>
        <main id="main" className="main" tabIndex={-1}>
          <div className="topbar">
            <AsOfSwitcher />
          </div>
          <Outlet />
        </main>
      </div>
      <Palette />
    </div>
  );
}
