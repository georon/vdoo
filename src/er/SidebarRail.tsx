// A collapsed sidebar, like VS Code's: a thin strip with an arrow to open it again and its tab names written sideways.
// Used by the desktop app and the VS Code extension's ER editor.
export function SidebarRail<T extends string>({ tabs, onOpen }: { tabs: { id: T; label: string }[]; onOpen: (tab?: T) => void }) {
  return <nav className="er-rail" aria-label="Sidebar (collapsed)">
    <button className="pill-btn" title="Show the sidebar" aria-label="Show the sidebar" aria-expanded="false" onClick={() => onOpen()}>›</button>
    {tabs.map((t) => <button key={t.id} className="er-rail-tab" title={`Show ${t.label}`} onClick={() => onOpen(t.id)}>{t.label}</button>)}
  </nav>;
}

/** The arrow at the end of an open sidebar's tabs that collapses it to the strip. */
export function CollapseButton({ onClick }: { onClick: () => void }) {
  return <button className="pill-btn er-collapse" title="Hide the sidebar" aria-label="Hide the sidebar" aria-expanded="true" onClick={onClick}>‹</button>;
}
