import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./config";

export const ownerKey = (id: string) => createHash("sha256").update(id).digest("hex");

export function forgetSchedules(id?: string) {
  if (!existsSync(DATA_DIR)) return;
  for (const name of readdirSync(DATA_DIR)) {
    if (!/^sync\.[a-f0-9]{64}\.json$/.test(name)) continue;
    const file = join(DATA_DIR, name);
    const { owner } = JSON.parse(readFileSync(file, "utf8"));
    if (!id || owner === ownerKey(id)) unlinkSync(file);
  }
}
