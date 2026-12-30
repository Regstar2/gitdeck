import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const launch = async () => execFileAsync("gh", ["auth", "token"], { timeout: 5000, windowsHide: true });
let pending: ReturnType<typeof launch> | undefined;

export function readGhToken() {
  // A later request must observe account switches and logouts, even after a failure.
  return pending ??= launch().finally(() => { pending = undefined; });
}
