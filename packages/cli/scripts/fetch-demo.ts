// Fetches the demo notes app from the totalmod-examples repo, at the commit pinned in
// demo-source.json, so a CLI build always bundles the same app. Run on its own
// (`pnpm --filter totalmod fetch:demo`) it fills packages/cli/.demo-source, which `npx totalmod
// demo` uses when run from a clone of this repo.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface DemoSourceRef {
  repo: string;
  ref: string;
  path: string;
}

const cli = join(import.meta.dirname, "..");

export function demoSourceRef(): DemoSourceRef {
  return JSON.parse(readFileSync(join(cli, "demo-source.json"), "utf8")) as DemoSourceRef;
}

/** The default checkout: packages/cli/.demo-source (gitignored). */
export const DEMO_SOURCE_DIR = join(cli, ".demo-source");

/**
 * Downloads the examples repo at the pinned commit and extracts the demo app and the repo's root
 * package.json into `dest`, keeping their paths. Returns the app's folder.
 */
export async function fetchDemoSource(dest = DEMO_SOURCE_DIR, source = demoSourceRef()) {
  const [owner, name] = source.repo.split("/");
  const url = `https://codeload.github.com/${source.repo}/tar.gz/${source.ref}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Downloading ${url} failed (${response.status}).`);

  const work = mkdtempSync(join(tmpdir(), "totalmod-demo-source-"));
  try {
    const archive = join(work, "source.tar.gz");
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    // GitHub names the archive's top folder <repo>-<commit>.
    const top = `${name ?? owner}-${source.ref}`;
    execFileSync("tar", [
      "-xzf",
      archive,
      "-C",
      dest,
      "--strip-components=1",
      `${top}/${source.path}`,
      `${top}/package.json`,
    ]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  writeFileSync(join(dest, "SOURCE.json"), `${JSON.stringify(source, null, 2)}\n`);
  return join(dest, source.path);
}

if (import.meta.main) {
  const app = await fetchDemoSource();
  console.log(`demo app fetched into ${app}`);
}
