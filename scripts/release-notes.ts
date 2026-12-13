// Builds the notes for one GitHub Release from the packages' Changesets changelogs.
// The six public packages are versioned together (a "fixed" group), so one release per
// version, tagged v<version>, replaces one release per package.
// Usage: node scripts/release-notes.ts [version]   (defaults to packages/cli's version)
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const packagesDir = join(root, "packages");

type Pkg = { name: string; version: string; changelog: string };

function loadPackages(): Pkg[] {
  const pkgs: Pkg[] = [];
  for (const dir of readdirSync(packagesDir)) {
    const manifest = JSON.parse(readFileSync(join(packagesDir, dir, "package.json"), "utf8"));
    if (manifest.private) continue;
    let changelog = "";
    try {
      changelog = readFileSync(join(packagesDir, dir, "CHANGELOG.md"), "utf8");
    } catch {
      continue;
    }
    pkgs.push({ name: manifest.name, version: manifest.version, changelog });
  }
  // The CLI (published as "totalmod") is the entry point people install, so it goes first.
  return pkgs.sort((a, b) =>
    a.name === "totalmod" ? -1 : b.name === "totalmod" ? 1 : a.name.localeCompare(b.name),
  );
}

// The lines under "## <version>" up to the next "## " heading.
function section(changelog: string, version: string): string[] {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${version}`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return end === -1 ? rest : rest.slice(0, end);
}

// Keep the real entries; drop "No changes" notes and "Updated dependencies" bullets (with their sub-bullets),
// which only restate that the fixed group moved together.
function entries(lines: string[]): Map<string, string[]> {
  const byType = new Map<string, string[]>();
  let type = "Changes";
  let skippingDeps = false;
  for (const line of lines) {
    if (line.startsWith("### ")) {
      type = line.slice(4).trim();
      skippingDeps = false;
      continue;
    }
    if (line.startsWith("- ")) {
      skippingDeps = line.startsWith("- Updated dependencies");
      if (!skippingDeps) byType.set(type, [...(byType.get(type) ?? []), line]);
      continue;
    }
    if (skippingDeps || !line.trim()) continue;
    // A continuation line of the previous entry.
    const list = byType.get(type);
    if (list?.length) list[list.length - 1] += `\n${line}`;
  }
  return byType;
}

const pkgs = loadPackages();
const version = process.argv[2] ?? pkgs.find((p) => p.name === "totalmod")?.version;
if (!version) throw new Error("No version given and packages/cli has none");

const order = ["Major Changes", "Minor Changes", "Patch Changes", "Changes"];
const merged = new Map<string, { pkg: string; text: string }[]>();
const seen = new Set<string>();
for (const pkg of pkgs) {
  for (const [type, list] of entries(section(pkg.changelog, version))) {
    for (const text of list) {
      if (seen.has(text)) continue;
      seen.add(text);
      merged.set(type, [...(merged.get(type) ?? []), { pkg: pkg.name, text }]);
    }
  }
}

const out: string[] = [];
const types = [...merged.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
for (const type of types) {
  out.push(`## ${type}`, "");
  for (const { pkg, text } of merged.get(type) ?? []) {
    out.push(text.replace(/^- /, `- **${pkg}**: `));
  }
  out.push("");
}
if (!types.length) out.push("Maintenance release: no user-facing changes.", "");

out.push(
  "## Install",
  "",
  "```sh",
  `npx totalmod@${version} init`,
  "```",
  "",
  `All packages are published at ${version}: ${pkgs.map((p) => `[\`${p.name}\`](https://www.npmjs.com/package/${p.name}/v/${version})`).join(", ")}.`,
);
process.stdout.write(`${out.join("\n")}\n`);
