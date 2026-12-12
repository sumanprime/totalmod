// Build step: puts a ready-to-install copy of the demo notes app in demo/, which ships in the npm
// package for `npx totalmod demo`. The app lives in the totalmod-examples repo; fetch-demo.ts
// downloads it at the commit pinned in demo-source.json.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { copyDemoApp } from "../src/demo.ts";
import { fetchDemoSource } from "./fetch-demo.ts";

const cli = join(import.meta.dirname, "..");
const { version } = JSON.parse(readFileSync(join(cli, "package.json"), "utf8")) as {
  version: string;
};
const out = join(cli, "demo");
rmSync(out, { recursive: true, force: true });
await copyDemoApp(await fetchDemoSource(), out, version);
console.log(`demo app bundled into ${out}`);
