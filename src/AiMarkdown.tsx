import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";

/**
 * An answer as Markdown. Mermaid ER code blocks get a button that replaces the schema with them; ```vdoospecs blocks
 * (the AI's updated app specs) get one that replaces the specs, when `onApplySpecs` is given.
 */
export const AiMarkdown = memo(function AiMarkdown({ text, onApply, onApplySpecs, streaming }:
  { text: string; onApply: (mermaid: string) => void; onApplySpecs?: (json: string) => void; streaming: boolean }) {
  return <ReactMarkdown remarkPlugins={[remarkBreaks]} skipHtml components={{
    a: ({ href, children }) => <a href={href} onClick={(event) => {
      event.preventDefault();
      if (href) void (window.vdooDesktop?.openLink(href) ?? window.open(href, "_blank", "noopener"));
    }}>{children}</a>,
    pre: ({ children }) => <>{children}</>,
    code: ({ className, children }) => {
      const source = String(children ?? "").replace(/\n$/, "");
      const block = /language-/.test(className ?? "") || source.includes("\n");
      if (!block) return <code>{children}</code>;
      const er = /language-mermaid/.test(className ?? "") && /^\s*(---[\s\S]*?---\s*)?erDiagram\b/.test(source);
      const specs = !!onApplySpecs && /language-vdoospecs/.test(className ?? "");
      return <div className="code-block">
        {/* The specs JSON is long and only meant for the button, so it starts folded. */}
        {specs ? <details><summary>Updated specs (JSON)</summary><pre><code className={className}>{source}</code></pre></details>
          : <pre><code className={className}>{source}</code></pre>}
        {(er || specs) && !streaming && <div className="code-actions">
          {er && <button className="btn primary small" onClick={() => onApply(source)}>Apply to diagram</button>}
          {specs && <button className="btn primary small" onClick={() => onApplySpecs!(source)}>Apply to specs</button>}
          <button className="link small" onClick={() => void navigator.clipboard.writeText(source)}>Copy</button>
        </div>}
      </div>;
    },
  }}>{text}</ReactMarkdown>;
});
