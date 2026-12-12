import { useEffect, useMemo, useState } from "react";
import type { Schema } from "../model";
import { toMermaid } from "../mermaid";

/** The schema as Mermaid text. Edits apply when you choose Apply, so a half-typed line never breaks the diagram. */
export function Source({ schema, onApply }: { schema: Schema; onApply: (text: string) => string | null }) {
  const generated = useMemo(() => toMermaid(schema).text, [schema]);
  const [text, setText] = useState(generated);
  const [error, setError] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  useEffect(() => { if (!edited) setText(generated); }, [generated, edited]);
  return <div className="source">
    <textarea aria-label="Mermaid source" spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setEdited(true); setError(null); }}
      onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const err = onApply(text); setError(err); if (!err) setEdited(false); } }} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="source-actions">
      <button className="btn primary" disabled={!edited} onClick={() => { const err = onApply(text); setError(err); if (!err) setEdited(false); }}>Apply (Ctrl+Enter)</button>
      <button className="btn ghost" disabled={!edited} onClick={() => { setText(generated); setEdited(false); setError(null); }}>Revert</button>
      <button className="link small" onClick={() => void navigator.clipboard.writeText(text)}>Copy</button>
    </div>
  </div>;
}
