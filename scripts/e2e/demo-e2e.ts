// End-to-end test of this checkout's packages in the demo notes app. The app and its Playwright
// suite live in the totalmod-examples repo: this fetches them at the commit pinned in
// packages/cli/demo-source.json, installs the packages packed from this checkout in place of the
// npm releases, and runs the suite in both modes (mock preview and production).
//
// Run after `pnpm build`: `pnpm test:e2e`. E2E_DATABASE_URL picks the production database (CI uses
// a Postgres service); without it the suite starts pglite-server. E2E_INSTALL_BROWSERS=1 installs
// Chromium with its system dependencies first (CI). E2E_DIR sets the work folder (CI uploads
// test results from it); otherwise it's a temp folder, removed after a passing run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDemoSource } from "../../packages/cli/scripts/fetch-demo.ts";

const root = join(import.meta.dirname, "../..");
const packages = ["core", "telemetry", "flags", "server", "widget"];
const { E2E_DIR, E2E_INSTALL_BROWSERS } = process.env;
const work = E2E_DIR || mkdtempSync(join(tmpdir(), "totalmod-e2e-"));
const tarballs = join(work, "tarballs");

function run(command: string, args: string[], cwd: string, env: Record<string, string> = {}) {
  // pnpm is a .cmd shim on Windows and needs a shell.
  execFileSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, ...env },
  });
}

let failed = false;
try {
  for (const name of packages) {
    const dir = join(root, "packages", name);
    if (!existsSync(join(dir, "dist")))
      throw new Error(`packages/${name} is not built: run pnpm build.`);
    run("pnpm", ["pack", "--pack-destination", tarballs], dir);
  }
  const packed = Object.fromEntries(
    readdirSync(tarballs).map((file) => {
      const name = file.replace(/-\d+\.\d+\.\d+.*\.tgz$/, "").replace(/^totalmod-/, "@totalmod/");
      return [name, `file:${join(tarballs, file)}`];
    }),
  );

  const app = await fetchDemoSource(join(work, "checkout"));
  // The demo depends on the npm releases; point it, and the packages' own dependencies on each
  // other, at this checkout's tarballs instead.
  const manifestPath = join(app, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const deps of [manifest.dependencies, manifest.devDependencies]) {
    for (const name of Object.keys(deps ?? {})) if (packed[name]) deps[name] = packed[name];
  }
  const checkoutRoot = JSON.parse(readFileSync(join(work, "checkout", "package.json"), "utf8"));
  manifest.devDependencies = { ...checkoutRoot.devDependencies, ...manifest.devDependencies };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(
    join(app, "pnpm-workspace.yaml"),
    [
      "packages: []",
      "allowBuilds:",
      "  esbuild: true",
      "  protobufjs: false",
      "overrides:",
      ...Object.entries(packed).map(([name, spec]) => `  "${name}": "${spec}"`),
      "",
    ].join("\n"),
  );

  run("pnpm", ["install", "--no-frozen-lockfile"], app);
  if (E2E_INSTALL_BROWSERS) {
    run("pnpm", ["exec", "playwright", "install", "--with-deps", "chromium"], app);
  }
  run("pnpm", ["run", "test:e2e"], app);
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (E2E_DIR || failed) console.log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
if (failed) process.exitCode = 1;
