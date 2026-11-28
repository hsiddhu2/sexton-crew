// One digest of everything the bundle is built from. The build writes it beside the bundle and a test compares it.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const BUILD_INPUTS = ["src", "package.json", "package-lock.json", "vite.config.ts", "source-hash.mjs"];

function walk(dir, out) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
}

export function sourceHash(root) {
  const files = [];
  for (const input of BUILD_INPUTS) {
    const full = path.join(root, input);
    if (!fs.existsSync(full)) continue;
    if (fs.statSync(full).isDirectory()) walk(full, files);
    else files.push(full);
  }
  const hash = crypto.createHash("sha256");
  for (const file of files) {
    hash.update(path.relative(root, file).split(path.sep).join("/"));
    hash.update("\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}
