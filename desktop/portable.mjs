import { build } from "vite";
import path from "node:path";
import fs from "node:fs";
const outDir = process.argv[2];
if (!outDir || fs.existsSync(outDir)) throw Error("Expected new dist path");
process.env.VITE_RELAY_PUBLIC = "1";
await build({
  publicDir: false,
  build: {
    outDir,
    license: { fileName: "third-party-licenses.md" },
    emptyOutDir: false,
  },
});
fs.copyFileSync("public/relay.svg", path.join(outDir, "relay.svg"));
if (!fs.existsSync(path.join(outDir, "third-party-licenses.md")))
  throw Error("Missing bundled licenses");
