import { useEffect, useLayoutEffect, useRef, useState } from "react";
import mermaid from "mermaid";
import type { Schema } from "./model";
import { toMermaid } from "./mermaid";
import { useDarkMode } from "./theme";

let renders = 0;
let initializedTheme = "";
function setup(dark: boolean) {
  const theme = dark ? "dark" : "default";
  if (initializedTheme === theme) return;
  // strict: Mermaid sanitizes every label, so a column comment can't add markup or script to the page.
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme, er: { useMaxWidth: false }, fontFamily: "inherit" });
  initializedTheme = theme;
}

interface Props {
  schema: Schema;
  selected: { kind: "table" | "relation"; id: string } | null;
  onTable: (id: string) => void;
  onRelation: (id: string) => void;
  onSvg?: (svg: string) => void;
  /** Show column comments in the drawing (they make tables much wider). */
  comments?: boolean;
  /** Changes when another schema is opened: the next drawing is fitted to the window if it is larger. */
  fitKey?: number;
  /** What the empty diagram suggests doing. */
  emptyHint?: string;
}

/**
 * Mermaid lays the diagram out. Its SVG names each entity `entity-<name>-<n>` and numbers each relationship line in the
 * order the lines are written, which is how a click is traced back to the table or relationship it belongs to.
 */
export function Diagram({ schema, selected, onTable, onRelation, onSvg, comments = true, fitKey = 0, emptyHint = "Add a table, paste Mermaid in the Source tab, or ask AI to design one." }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  // The drawing's unscaled size: the scroll area is sized to the scaled drawing so zooming out leaves no empty scroll.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const fitted = useRef(-1);
  const dark = useDarkMode();
  const handlers = useRef({ onTable, onRelation, onSvg });
  handlers.current = { onTable, onRelation, onSvg };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!schema.tables.length) { el.replaceChildren(); setError(""); return; }
    let current = true;
    setup(dark);
    const { text, relationOrder } = toMermaid(schema, { comments });
    const tableIds = new Map(schema.tables.map((t) => [t.name, t.id]));
    mermaid.render(`vdoo-diagram-${++renders}`, text).then(({ svg }) => {
      if (!current) return;
      el.innerHTML = svg;
      setError("");
      wire(el, tableIds, relationOrder, handlers);
      handlers.current.onSvg?.(svg);
      const next = { w: el.offsetWidth, h: el.offsetHeight };
      setSize(next);
      // A newly opened schema is fitted to the window's width (from its top), but never drawn larger than 100%.
      if (fitted.current !== fitKey) {
        fitted.current = fitKey;
        setZoom(Math.min(1, fitWidthZoom(next) ?? 1));
        requestAnimationFrame(() => scroller.current?.scrollTo(0, 0));
      }
    }).catch((e: unknown) => {
      if (!current) return;
      setError(e instanceof Error ? e.message.split("\n")[0] : "Mermaid couldn't draw this diagram.");
      document.getElementById(`dvdoo-diagram-${renders}`)?.remove(); // Mermaid leaves its error graphic behind
    });
    return () => { current = false; };
  }, [schema, dark, comments, fitKey]);

  /**
   * The Fit button, and a newly opened diagram: the zoom that makes the drawing as wide as the visible area, shown from its top. The bottom may need scrolling; when it
   * does, the vertical scrollbar takes its width too.
   */
  const fitWidthZoom = (natural = size) => {
    const box = scroller.current;
    if (!box || !natural?.w || !natural.h) return null;
    const full = box.offsetWidth;
    const z = full / natural.w;
    return clamp(natural.h * z > box.clientHeight ? (full - scrollbarWidth()) / natural.w : z);
  };
  // Keep the point under the middle of the view in place when zooming with the buttons.
  const zoomTo = (next: number) => {
    const box = scroller.current, to = clamp(next);
    if (box) {
      const cx = (box.scrollLeft + box.clientWidth / 2) / zoom, cy = (box.scrollTop + box.clientHeight / 2) / zoom;
      requestAnimationFrame(() => box.scrollTo(cx * to - box.clientWidth / 2, cy * to - box.clientHeight / 2));
    }
    setZoom(to);
  };
  useLayoutEffect(() => { if (!schema.tables.length) setSize(null); }, [schema.tables.length]);

  // Marks the selection without drawing the diagram again.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.querySelectorAll(".vdoo-selected").forEach((n) => n.classList.remove("vdoo-selected"));
    if (selected) el.querySelectorAll(`[data-vdoo-${selected.kind}="${CSS.escape(selected.id)}"]`).forEach((n) => n.classList.add("vdoo-selected"));
  });

  return <div className="diagram-wrap">
    <div ref={scroller} className="diagram-scroll" onWheel={(event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((z) => clamp(z * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
    }}>
      {!schema.tables.length && <div className="diagram-empty"><p>No tables yet.</p><p>{emptyHint}</p></div>}
      <div className="diagram-sizer" style={size ? { width: size.w * zoom, height: size.h * zoom } : undefined}>
        <div ref={host} className="diagram" style={{ transform: `scale(${zoom})` }} aria-label="ER diagram" role="img" />
      </div>
    </div>
    <div className="zoom" role="group" aria-label="Zoom">
      <button className="pill-btn" title="Zoom out" aria-label="Zoom out" onClick={() => zoomTo(zoom / 1.2)}>−</button>
      <button className="pill-btn zoom-level" title="Reset zoom" onClick={() => zoomTo(1)}>{Math.round(zoom * 100)}%</button>
      <button className="pill-btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoomTo(zoom * 1.2)}>+</button>
      <button className="pill-btn zoom-level" title="Fit the diagram's width to the window" disabled={!size} onClick={() => {
        const z = fitWidthZoom();
        if (z) { setZoom(z); requestAnimationFrame(() => scroller.current?.scrollTo(0, 0)); }
      }}>Fit</button>
    </div>
    {error && <div className="diagram-error" role="alert">{error}</div>}
  </div>;
}

const clamp = (z: number) => Math.min(4, Math.max(0.05, z));

/** How wide a vertical scrollbar is here (0 where scrollbars overlay the content). */
let scrollbar: number | null = null;
function scrollbarWidth() {
  if (scrollbar === null) {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:100px;overflow:scroll";
    document.body.append(probe);
    scrollbar = probe.offsetWidth - probe.clientWidth;
    probe.remove();
  }
  return scrollbar;
}

type Handlers = React.RefObject<{ onTable: (id: string) => void; onRelation: (id: string) => void }>;

function wire(el: HTMLElement, tableIds: Map<string, string>, relationOrder: string[], handlers: Handlers) {
  const bind = (node: Element, kind: "table" | "relation", id: string, label: string) => {
    node.setAttribute(`data-vdoo-${kind}`, id);
    node.classList.add("vdoo-clickable");
    node.setAttribute("tabindex", "0");
    node.setAttribute("role", "button");
    node.setAttribute("aria-label", label);
    const open = () => (kind === "table" ? handlers.current.onTable(id) : handlers.current.onRelation(id));
    node.addEventListener("click", (event) => { event.stopPropagation(); open(); });
    node.addEventListener("keydown", (event) => {
      const key = (event as KeyboardEvent).key;
      if (key === "Enter" || key === " ") { event.preventDefault(); open(); }
    });
  };

  for (const node of el.querySelectorAll("g.node")) {
    const match = /entity-(.+)-\d+$/.exec(node.id || node.getAttribute("data-id") || "");
    const id = match && tableIds.get(match[1]);
    if (id) bind(node, "table", id, `Edit table ${match[1]}`);
  }

  const edgeIndex = (node: Element) => {
    const match = /_(\d+)$/.exec(node.getAttribute("data-id") || node.id || "");
    return match ? Number(match[1]) : -1;
  };
  const lines = [...el.querySelectorAll("path.relationshipLine")];
  lines.forEach((path, position) => {
    const index = edgeIndex(path);
    const id = relationOrder[index >= 0 ? index : position];
    if (!id) return;
    // A wide, invisible copy of the line makes thin and dashed lines easy to click.
    const hit = path.cloneNode() as SVGPathElement;
    hit.removeAttribute("id");
    hit.removeAttribute("marker-start");
    hit.removeAttribute("marker-end");
    hit.removeAttribute("style");
    hit.setAttribute("class", "vdoo-hit");
    path.after(hit);
    bind(hit, "relation", id, "Edit relationship");
    path.setAttribute("data-vdoo-relation", id);
  });
  const labels = [...el.querySelectorAll("g.edgeLabel")];
  labels.forEach((label, position) => {
    const index = edgeIndex(label.querySelector("[data-id]") ?? label);
    const id = relationOrder[index >= 0 ? index : position];
    if (id && label.textContent?.trim()) bind(label, "relation", id, `Edit relationship ${label.textContent.trim()}`);
  });
}
