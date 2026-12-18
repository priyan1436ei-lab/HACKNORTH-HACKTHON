import { build } from "esbuild";
await build({
  entryPoints: ["quick/client.jsx"],
  outfile: "quick/app.js",
  bundle: true,
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
await build({
  entryPoints: ["quick/server.mjs"],
  outfile: "quick/start.cjs",
  platform: "node",
  bundle: true,
});
