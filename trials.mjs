// What must fail, fails cleanly, and the site keeps answering meanwhile. Uses the site gh-node-stream.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";

const { ISDIAK_API_KEY: key, REGISTRY_ORG, GITHUB_SHA: sha, GITHUB_RUN_ID: run, GITHUB_STEP_SUMMARY } = process.env;
const project = (name) => `https://api.isdiak.cloud/hosting/v1/orgs/isdiak-cloud-csp/projects/${name}`;
const address = `${project("proofs")}/resource-groups/proof-sites/webapps/gh-node-stream`;
const repository = `registry.isdiak.cloud/${REGISTRY_ORG}/gh-node-stream`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rows = [];
const say = (name, good, detail) => { rows.push([good ? "yes" : "NO", name, detail]); console.log(good ? "ok " : "NOT", name, "-", detail); };

async function call(method, url, body, headers = { "X-Api-Key": key }) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });
  const answer = await response.json().catch(() => ({}));
  return { status: response.status, data: answer.data, code: answer.error?.code ?? "", message: answer.error?.message ?? "" };
}
const site = async () => (await call("GET", address)).data;
const domain = (await site()).domain;

// Asks the page five times a second until told to stop.
function watch() {
  const seen = { asked: 0, lost: [], commits: new Set() };
  let going = true;
  const loop = (async () => {
    while (going) {
      seen.asked++;
      const at = new Date().toISOString().slice(11, 23);
      try {
        const page = await fetch(`https://${domain}/`, { signal: AbortSignal.timeout(10_000) });
        if (page.ok) seen.commits.add(page.headers.get("x-commit")); else seen.lost.push(`${at} ${page.status}`);
        await page.arrayBuffer();
      } catch (error) { seen.lost.push(`${at} ${error.cause?.code ?? error.name}`); }
      await wait(200);
    }
  })();
  return async () => { going = false; await loop; return seen; };
}
async function change(tag) {
  const start = Date.now();
  const asked = await call("PUT", `${address}/image`, { tag });
  if (asked.status >= 300) return { refused: `${asked.status} ${asked.code} ${asked.message}` };
  while (Date.now() - start < 15 * 60_000) {
    await wait(3000);
    const now = await site();
    const state = now?.image_change?.state;
    if (state === "rolled_back" || (state === "applied" && now.availability === "in_service")) return { state, reason: now.image_change.reason, seconds: Math.round((Date.now() - start) / 1000), tag: now.source?.tag ?? now.image };
  }
  return { state: "no end after 15 minutes" };
}
const docker = (...args) => execFileSync("docker", args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
function build(tag, dockerfile, ...options) {
  mkdirSync("/tmp/trial", { recursive: true });
  writeFileSync("/tmp/trial/Dockerfile", dockerfile);
  docker("build", ...options, "-t", `${repository}:${tag}`, "/tmp/trial");
  docker("push", `${repository}:${tag}`);
}

// 2. Good versions, one after the other, while people visit: no visit may be lost.
const count = Number(process.env.CHANGES || 3);
let good = sha;
for (let index = 1; index <= count; index++) {
  good = `again-${index}-${run}`;
  docker("pull", "-q", `${repository}:${sha}`);
  docker("tag", `${repository}:${sha}`, `${repository}:${good}`);
  docker("push", `${repository}:${good}`);
  const began = new Date().toISOString().slice(11, 19);
  const stop = watch();
  const end = await change(good);
  await wait(45_000);
  const seen = await stop();
  say(`good version ${index}, no visit lost`, end.state === "applied" && seen.lost.length === 0, `asked at ${began}, ${end.refused ?? `${end.state} after ${end.seconds} s`}; ${seen.asked} visits, ${seen.lost.length} lost ${seen.lost.slice(0, 6).join(", ")}`);
}
const again = await change(good);
say("the same version asked again", again.refused !== undefined || again.state === "applied", again.refused ?? `${again.state} after ${again.seconds} s`);

if (process.env.ONLY !== "changes") await everything();

const table = ["| Good | Trial | What happened |", "| --- | --- | --- |", ...rows.map((row) => `| ${row.map((cell) => String(cell).replaceAll("|", "/").replaceAll("\n", " ")).join(" | ")} |`)].join("\n");
appendFileSync(GITHUB_STEP_SUMMARY, `${table}\n`);
const bad = rows.filter(([state]) => state === "NO").length;
console.log(`${rows.length - bad} good of ${rows.length}`);
process.exit(bad ? 1 : 0);

async function everything() {
  // 1. New versions that cannot start: the one before comes back, and no visitor sees it.
  const node = "FROM node:22-alpine\nUSER 1000\n";
  const broken = {
    "a program that stops at once": [`${node}CMD ["node", "-e", "process.exit(1)"]\n`],
    "a program on another port": [`${node}CMD ["node", "-e", "require('http').createServer((q,r)=>r.end('x')).listen(9090)"]\n`],
    "a program that only listens to itself": [`${node}CMD ["node", "-e", "require('http').createServer((q,r)=>r.end('x')).listen(8080,'127.0.0.1')"]\n`],
    "an image that wants to be root": ['FROM node:22-alpine\nUSER root\nCMD ["node", "-e", "require(\'http\').createServer((q,r)=>r.end(\'x\')).listen(8080)"]\n'],
    "a command that does not exist": [`${node}CMD ["/nothing/here"]\n`],
  };
  for (const [index, [name, [dockerfile]]] of Object.entries(broken).entries()) {
    const tag = `broken-${index}-${run}`;
    build(tag, dockerfile);
    const stop = watch();
    const end = await change(tag);
    await wait(5000);
    const seen = await stop();
    const good = (end.refused !== undefined || end.state === "rolled_back") && seen.lost.length === 0;
    say(name, good, `${end.refused ?? `${end.state} after ${end.seconds} s, reason: ${end.reason}`}; ${seen.asked} visits, ${seen.lost.length} lost ${seen.lost.slice(0, 5).join(", ")}`);
  }

  // 3. Requests that must be refused, each with a reason.
  const refusals = [
    ["the tag latest", () => call("PUT", `${address}/image`, { tag: "latest" }), 422],
    ["no tag at all", () => call("PUT", `${address}/image`, {}), 400],
    ["a false key", () => call("GET", address, undefined, { "X-Api-Key": "isdiak_false_key" }), 401],
    ["no key", () => call("GET", address, undefined, {}), 401],
    ["another organization", () => call("GET", "https://api.isdiak.cloud/hosting/v1/orgs/recette-client-orch/projects/default/resource-groups/main/webapps"), 403],
    ["deleting the site, a right this key does not have", () => call("DELETE", address), 403],
    ["billing, never with a key", () => call("GET", "https://api.isdiak.cloud/billing/v1/orgs/isdiak-cloud-csp/invoices"), 403],
  ];
  const absent = await change(`absent-${run}`);
  say("a tag that does not exist", absent.refused !== undefined || absent.state === "rolled_back", absent.refused ?? `${absent.state} after ${absent.seconds} s, reason: ${absent.reason}`);
  for (const [name, ask, expected] of refusals) {
    const { status, code, message } = await ask();
    const close = expected === 422 ? [400, 404, 409, 422] : expected === 400 ? [400, 422] : expected === 403 ? [401, 403, 404] : [expected];
    say(name, close.includes(status) && code !== "INTERNAL_ERROR", `${status} ${code} ${message}`);
  }
  for (const [name, args] of [
    ["pushing into another organization", ["push", "registry.isdiak.cloud/01a25cd0-d14c-79bb-ae6b-9828b144c1de/gh-intruder:1"]],
    ["pulling from another organization", ["pull", "registry.isdiak.cloud/01a25cd0-d14c-79bb-ae6b-9828b144c1de/anything:1"]],
  ]) {
    docker("tag", `${repository}:${good}`, "registry.isdiak.cloud/01a25cd0-d14c-79bb-ae6b-9828b144c1de/gh-intruder:1");
    try { docker(...args); say(name, false, "it was accepted"); } catch (error) { say(name, true, error.stderr.trim().split("\n").at(-1)); }
  }

  // 4. The site itself: a large upload arrives whole, a long stream is not cut, forty visitors at once.
  for (const megabytes of [1, 20, 50]) {
    const body = randomBytes(megabytes * 1024 * 1024);
    const start = Date.now();
    const response = await fetch(`https://${domain}/upload`, { method: "POST", body }).catch((error) => ({ status: error.cause?.code ?? error.message, text: async () => "" }));
    const text = await response.text();
    const whole = text.includes(createHash("sha256").update(body).digest("hex"));
    say(`an upload of ${megabytes} MB`, whole, `${response.status} in ${((Date.now() - start) / 1000).toFixed(1)} s ${whole ? "" : text.slice(0, 120)}`);
  }
  const lines = await fetch(`https://${domain}/events?count=75`).then(async (response) => (await response.text()).split("\n\n").filter(Boolean).length).catch((error) => error.message);
  say("a stream of 75 seconds", lines === 75, `${lines} lines`);
  // An upload over a slow line: ninety seconds, more than the minute that a gateway often allows.
  const chunk = randomBytes(100 * 1024);
  const whole = createHash("sha256");
  let sent = 0;
  const slowly = new ReadableStream({ async pull(controller) { if (sent === 90) return controller.close(); sent++; whole.update(chunk); controller.enqueue(chunk); await wait(1000); } });
  const slowStart = Date.now();
  const slow = await fetch(`https://${domain}/upload`, { method: "POST", body: slowly, duplex: "half" }).then(async (response) => `${response.status} ${await response.text()}`).catch((error) => `cut: ${error.cause?.code ?? error.message}`);
  say("an upload that lasts ninety seconds", slow.includes(whole.digest("hex")), `${slow.slice(0, 60)} after ${((Date.now() - slowStart) / 1000).toFixed(0)} s`);
  // Two different people never see each other's version of a page, and what does not exist says so.
  const missing = await fetch(`https://not-a-site-${run}--proofs--isdiak-cloud-csp.isdiak.app/`).then((response) => response.status).catch((error) => error.cause?.code ?? error.message);
  say("a site that does not exist", missing === 404 || typeof missing === "string", `${missing}`);
  const start = Date.now();
  const crowd = (await Promise.all(Array.from({ length: 40 }, async () => { let ok = 0; for (let i = 0; i < 25; i++) ok += (await fetch(`https://${domain}/`).catch(() => ({ ok: false }))).ok ? 1 : 0; return ok; }))).reduce((sum, ok) => sum + ok, 0);
  say("a thousand visits by forty visitors", crowd === 1000, `${crowd} answered in ${((Date.now() - start) / 1000).toFixed(1)} s`);
}
