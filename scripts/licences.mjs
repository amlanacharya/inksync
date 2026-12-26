// Lists the licences of what ships and fails on one that could not be distributed with an MIT project.
import { readFileSync } from "node:fs";

const { packages } = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
// These declare no licence in package.json. Each was read in the package's own files.
const READ = { format: "MIT", fuzzy: "MIT", khroma: "MIT" };
const count = new Map();
const refused = [];
for (const [path, entry] of Object.entries(packages)) {
  if (!path.includes("node_modules/") || entry.dev || entry.link) continue;
  let licence = entry.license;
  if (!licence) {
    try { licence = JSON.parse(readFileSync(new URL(`../${path}/package.json`, import.meta.url), "utf8")).license; } catch { /* not installed on this platform */ }
  }
  licence ??= READ[path.replace(/^.*node_modules\//, "")] ?? "UNKNOWN";
  count.set(licence, (count.get(licence) ?? 0) + 1);
  if (/GPL|SSPL|UNLICENSED|UNKNOWN|SEE LICEN/i.test(licence) && !/ OR (MIT|Apache)|\((MIT|Apache)[^)]* OR /i.test(licence)) refused.push(`${path.replace(/^.*node_modules\//, "")}: ${licence}`);
}
console.log([...count].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${n}\t${name}`).join("\n"));
if (refused.length) {
  console.error(`\nCheck these:\n${refused.join("\n")}`);
  process.exit(1);
}
