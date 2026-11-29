import { Modal } from "./Modal";

export interface ImportNote { file: string; message: string }

/** What an import brought in, and what it left out or changed, grouped by file. */
export function ImportReport({ title, summary, notes, onClose }: { title: string; summary: string; notes: ImportNote[]; onClose: () => void }) {
  const files = [...new Set(notes.map((n) => n.file))];
  return <Modal title={title} wide onClose={onClose} footer={<><span className="spacer" /><button className="btn primary" autoFocus onClick={onClose}>OK</button></>}>
    <p>{summary}</p>
    {notes.length > 0 && <>
      <p className="hint">vdoo keeps what Studio can design. These were left out or changed; the rest is ready to edit.</p>
      <div className="import-notes">
        {files.map((file) => <section key={file}>
          <h4>{file}</h4>
          <ul>{notes.filter((n) => n.file === file).map((n, i) => <li key={i}>{n.message}</li>)}</ul>
        </section>)}
      </div>
    </>}
  </Modal>;
}
