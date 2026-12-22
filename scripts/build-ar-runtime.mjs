// Builds public/ar-runtime.js: our AR for brand websites (see src/ar-runtime/entry.ts).
// Runs before `next dev` and `next build`; the output is generated, so it isn't committed.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
await build({
  entryPoints: [`${root}src/ar-runtime/entry.ts`],
  outfile: `${root}public/ar-runtime.js`,
  bundle: true,
  minify: true,
  format: "iife",
  target: ["chrome100"],
  alias: { "@": `${root}src` },
  legalComments: "none",
  logLevel: "warning",
});
console.log("Built public/ar-runtime.js");
