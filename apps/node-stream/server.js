// A page, a page that thinks, a stream that lasts, an upload that is counted, and a clean stop.
const http = require("node:http");
const crypto = require("node:crypto");
const born = new Date().toISOString();

const server = http.createServer((request, response) => {
  response.setHeader("X-Commit", process.env.COMMIT);
  const url = new URL(request.url, "http://site");
  if (url.pathname === "/events") {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    let n = 0;
    const timer = setInterval(() => {
      response.write(`data: ${++n}\n\n`);
      if (n >= Number(url.searchParams.get("count") ?? 60)) { clearInterval(timer); response.end(); }
    }, 1000);
    request.on("close", () => clearInterval(timer));
  } else if (url.pathname === "/quiet") {
    // A page that thinks: not one byte before its answer.
    const seconds = Math.min(Number(url.searchParams.get("seconds")) || 0, 280);
    setTimeout(() => response.end(`silent for ${seconds} s\n`), seconds * 1000);
  } else if (request.method === "POST") {
    const hash = crypto.createHash("sha256");
    let bytes = 0;
    request.on("data", (part) => { bytes += part.length; hash.update(part); });
    request.on("end", () => response.end(JSON.stringify({ bytes, sha256: hash.digest("hex") }) + "\n"));
  } else {
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.end(`Node ${process.version}, commit ${process.env.COMMIT}, started ${born}\n`);
  }
});
server.listen(8080, "0.0.0.0");
process.on("SIGTERM", () => server.close(() => process.exit(0)));
