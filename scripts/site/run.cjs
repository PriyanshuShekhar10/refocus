// Runs a TypeScript script that uses the app's "@/..." imports:
//   node scripts/site/run.cjs scripts/site/seed.ts [args]
/* eslint-disable @typescript-eslint/no-require-imports -- plain CommonJS runner */
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const jiti = require("jiti")(__filename, { alias: { "@": root } });
const script = process.argv[2];
if (!script) {
  console.error("usage: node scripts/site/run.cjs <script.ts> [args]");
  process.exit(1);
}
jiti(path.resolve(process.cwd(), script));
