import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { api } from "../server/aegis/core.mjs";
const key = randomBytes(32).toString("hex");
const server = createServer(async (req, res) => {
  const send = (code, type, body) => {
    res.writeHead(code, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
    });
    res.end(body);
  };
  if (req.headers.host !== "127.0.0.1:" + server.address().port)
    return send(403, "text/plain", "Invalid host");
  if (req.url === "/")
    return send(
      200,
      "text/html",
      '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>AEGIS X | Local demo</title><link rel=stylesheet href=/app.css><div id=root></div><script src=/app.js></script>',
    );
  if (["/app.js", "/app.css"].includes(req.url))
    return send(
      200,
      req.url.endsWith("js") ? "text/javascript" : "text/css",
      readFileSync(__dirname + req.url),
    );
  if (
    req.method !== "POST" ||
    req.url !== "/api/v1/aegis" ||
    req.headers.authorization !== "Bearer " + key
  )
    return send(
      401,
      "application/json",
      '{"error":"Open the launch link from your terminal"}',
    );
  try {
    let data = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 12000) throw Error("Too large");
    }
    send(
      200,
      "application/json",
      JSON.stringify(api("local-demo", JSON.parse(data))),
    );
  } catch (e) {
    send(400, "application/json", JSON.stringify({ error: e.message }));
  }
});
server.listen(0, "127.0.0.1", () => {
  const url = "http://127.0.0.1:" + server.address().port + "/#" + key;
  console.log(url);
  if (process.platform === "win32")
    execFile("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
});
