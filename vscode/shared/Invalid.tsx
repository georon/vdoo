// Shown instead of an editor when its file can't be read, with a way to fix it as text.
import { send } from "./bridge";

export function Invalid({ title, message }: { title: string; message: string }) {
  return <div className="vs-invalid">
    <h2>{title}</h2>
    <p>{message}</p>
    <button className="btn primary" onClick={() => send({ type: "openAsText" })}>Open it as text</button>
  </div>;
}
