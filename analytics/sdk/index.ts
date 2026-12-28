export { Recorder, type RecorderOptions } from "./recorder.ts";
import { closeSession, owned, setOwned } from "./session.ts";

/**
 * Deletes everything this browser has recorded. Tokens that could not be used are
 * kept, so calling it again retries them. Resolves to true once nothing is left.
 */
export async function forget(endpoint: string): Promise<boolean> {
  closeSession();
  const tokens = owned();
  if (!tokens.length) return true;
  try {
    const res = await fetch(endpoint + "/forget", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ sessions: tokens.map(({ sid, key }) => ({ sid, key })) }),
    });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  setOwned([]);
  return true;
}
