const base = { className: "nav-icon", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const Icon = {
  Brief: () => <svg {...base}><path d="M4 5h16M4 12h16M4 19h10" /></svg>,
  Truck: () => <svg {...base}><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>,
  Box: () => <svg {...base}><path d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10" /></svg>,
  Drop: () => <svg {...base}><path d="M12 3s6 6.2 6 10.4A6 6 0 0 1 6 13.4C6 9.2 12 3 12 3z" /></svg>,
  Chart: () => <svg {...base}><path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6" /></svg>,
  Flag: () => <svg {...base}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>,
  Sliders: () => <svg {...base}><path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 5v4M7 15v4" /></svg>,
  Pulse: () => <svg {...base}><path d="M3 12h4l2.5-6 4 12 2.5-6H21" /></svg>,
  Clock: () => <svg {...base}><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></svg>,
  Code: () => <svg {...base}><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12" /></svg>,
  Search: () => <svg {...base}><circle cx="11" cy="11" r="6" /><path d="M20 20l-4-4" /></svg>,
  Sun: () => <svg {...base}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  Moon: () => <svg {...base}><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" /></svg>,
  Phone: () => <svg {...base}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>,
};
