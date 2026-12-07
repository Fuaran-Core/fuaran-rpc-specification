// The publication sweep: nothing this repository publishes names what is not public. It reads every
// file the repository tracks or is about to track, and every commit message reachable from HEAD.
//
//   node tools/check-publication.mjs [--root D]
//
// Each rule's pattern is assembled from fragments, so this file does not itself contain what it
// refuses. Node's standard library only. Exit 0 when the sweep finds nothing.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const rootAt = args.indexOf("--root");
const root = rootAt >= 0 ? resolve(args[rootAt + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");

const j = (...parts) => parts.join("");
const rule = (name, source, flags = "gi") => ({ name, pattern: new RegExp(source, flags) });
const RULES = [
  rule("a company name outside the copyright line", j("\\bDiam", "etrical\\b(?! Ltd\\b)"), "g"),
  rule("a platform name", j("\\bTool", "Up\\b|\\bfo", "rge\\b")),
  rule("a private component", j("\\bFuaran[-.](Bu", "ild|Road", "map|Disp", "atch|Ju", "dge|Wit", "ness|A", "pp)\\b")),
  rule("a private tool", j("\\broadmap", "ctl\\b|\\bfuaran-bu", "ild\\b|\\broadmap-eng", "ine\\b")),
  rule("a private workspace term", j("\\bsibling re", "pos?\\b|\\bprivate sib", "lings?\\b|\\best", "ates?\\b|\\bcamp", "aigns?\\b")),
  rule("a private project", j("\\bcook", "book\\b|\\beval-su", "ite\\b|\\borchestrator-de", "mo\\b")),
  rule("a private workflow verb", j("\\bdisp", "atch (take|fold|gate)\\b")),
  rule(
    "a private command",
    j("\\bRefine Road", "map\\b|\\bSuggest feat", "ures\\b|\\bAccept sugg", "estions\\b|\\bMake it s", "o\\b|\\bSync A", "ll\\b|\\bFull Anal", "ysis\\b"),
  ),
  rule("a workspace path", j("\\bFuaran/Fuaran-[A-Za-z]|[A-Za-z]:[\\\\/]re", "pos\\b|/c/re", "pos\\b")),
];

/** The files to sweep: what git tracks or would add; in a tree that is no repository, every file. */
function files() {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.toString("utf8").split("\0").filter(Boolean);
  } catch {
    const found = [];
    const walk = (dir, prefix) => {
      for (const name of readdirSync(dir)) {
        const rel = prefix ? `${prefix}/${name}` : name;
        if (statSync(join(dir, name)).isDirectory()) walk(join(dir, name), rel);
        else found.push(rel);
      }
    };
    walk(root, "");
    return found;
  }
}

/** The commit messages reachable from HEAD; none in a tree that is no repository. */
function messages() {
  try {
    const out = execFileSync("git", ["-C", root, "log", "--format=%H%x00%B%x01"], { stdio: ["ignore", "pipe", "ignore"] });
    return out
      .toString("utf8")
      .split("\x01")
      .map((entry) => entry.trim().split("\0"))
      .filter(([sha]) => sha);
  } catch {
    return [];
  }
}

const findings = [];
const sweep = (where, text) => {
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const r of RULES) {
      r.pattern.lastIndex = 0;
      const m = r.pattern.exec(line);
      if (m) findings.push(`${where}:${i + 1}: ${r.name} ('${m[0]}')`);
    }
  });
};

const swept = files();
for (const f of swept) {
  let text;
  try {
    text = readFileSync(join(root, f), "utf8");
  } catch {
    continue; // listed and since removed from the working tree
  }
  sweep(f, text);
  sweep(`${f} (its name)`, f);
}
const log = messages();
for (const [sha, body] of log) sweep(`commit ${sha.slice(0, 7)}`, body ?? "");

for (const f of findings) console.error(`PUBLIC    ${f}`);
if (findings.length) {
  console.error(`check-publication: ${findings.length} finding(s)`);
  process.exit(1);
}
console.log(`check-publication: ${swept.length} file(s) and ${log.length} commit message(s) name nothing private`);
