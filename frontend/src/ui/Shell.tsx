import { NavLink, Outlet, Link } from "react-router-dom";
import { useAsOf } from "../state/asof";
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
  { to: "/production", label: "Production errors", icon: Icon.Pulse },
  { to: "/api", label: "API", icon: Icon.Code },
];

export function Shell() {
  const { asOf, to } = useAsOf();
  const [theme, setTheme] = useTheme();
  const brief = useBrief(asOf);
  const openIssues = brief.data?.issues.open ?? 0;
  const dark = theme === "dark" || (theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side">
        <Link to={to("/")} className="brand" aria-label="RushDesk home">
          <span className="brand-mark" aria-hidden="true">R</span>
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
