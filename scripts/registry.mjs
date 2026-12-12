// The schema registry (registry.json): write it, or check it against main's.
//
//   node scripts/registry.mjs write [--major <id>,<id>] [--retire <id>]
//       Rebuilds registry.json from the source. Keeps versions; bumps patch for annotation changes and minor for
//       compatible changes. A backward-incompatible change stops with the list of breaks unless its id is in --major.
//   node scripts/registry.mjs check [--base <main's registry.json>]
//       Fails when registry.json is stale (a schema changed and the registry was not rewritten) or, with --base, when
//       a change against main is not versioned or breaks compatibility without a major bump. A missing or empty
//       base file (main has no registry yet) only skips the comparison.
// Needs a build first (npm run build).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { compareRegistries, currentEntries, loadRegistry, rebuildRegistry, staleEntries } from "../dist/index.js";

const file = new URL("../registry.json", import.meta.url);
const [cmd, ...args] = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const list = (name) => (opt(name) ?? "").split(",").map((s) => s.trim()).filter(Boolean);

if (cmd === "write") {
  const prev = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  try {
    const next = rebuildRegistry(prev, currentEntries(), { major: list("--major"), retire: list("--retire") });
    // One entry per line: a diff shows exactly which ids changed.
    const lines = (xs) => xs.map((x) => `  ${JSON.stringify(x)}`).join(",\n");
    writeFileSync(file, `{\n "format": 1,\n "entries": [\n${lines(next.entries)}\n ]${next.retired ? `,\n "retired": [\n${lines(next.retired)}\n ]` : ""}\n}\n`);
    console.log(`registry.json: ${next.entries.length} entries written.`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
} else if (cmd === "check") {
  const head = loadRegistry();
  const stale = staleEntries(head);
  let failed = false;
  if (stale.length) {
    failed = true;
    console.error(`registry.json is stale; run: node scripts/registry.mjs write\n- ${stale.join("\n- ")}`);
  }
  const basePath = opt("--base");
  const baseText = basePath && existsSync(basePath) ? readFileSync(basePath, "utf8").trim() : "";
  if (!baseText) console.log("No base registry (main has none yet): compatibility comparison skipped.");
  else {
    const r = compareRegistries(JSON.parse(baseText), head);
    for (const n of r.notes) console.log(`  ${n}`);
    if (!r.ok) { failed = true; console.error(`Schema compatibility gate failed:\n- ${r.problems.join("\n- ")}`); }
  }
  if (failed) process.exit(1);
  console.log(`Schema registry: ${head.entries.length} entries, current${baseText ? ", compatible with main" : ""}.`);
} else {
  console.error("usage: registry.mjs write [--major ids] [--retire ids] | check [--base file]");
  process.exit(2);
}
