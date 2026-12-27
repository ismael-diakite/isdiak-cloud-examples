// Creates ten small sites in the same second, while somebody visits another site every second, and times each step a customer waits for: the creation, the certificate, the first page.
import net from "node:net";
import { connect } from "node:tls";
// Node gives an address 250 ms to answer before it gives up: too short from far away.
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
const key = process.env.ISDIAK_API_KEY;
const sites = "https://api.isdiak.cloud/hosting/v1/orgs/isdiak-cloud-csp/projects/proofs/resource-groups/proof-sites/webapps";
/** The commit whose images are all in the registry. */
const TAG = "17b89ca7117453e0ef3aaba9185f8180ad1d1870";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: { "X-Api-Key": key, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const answer = await response.json().catch(() => ({}));
  return { status: response.status, data: answer.data, error: answer.error };
}
const grid = (await (await fetch("https://api.isdiak.cloud/billing/v1/public/hosting-price-grid")).json()).data;
const plan = grid.plan_versions.filter((version) => version.plan === "shared" && new Date(version.effective_from) <= new Date()).at(-1);
const steps = Object.fromEntries(plan.features.map((feature) => [feature.id, feature.steps_milli_units]));

/** The certificate the site shows, or null while it is not a good one. */
const certificate = (host) => new Promise((resolve) => {
  const socket = connect({ host, port: 443, servername: host, timeout: 8000 }, () => {
    const seen = socket.authorized ? socket.getPeerCertificate() : null;
    socket.end();
    resolve(seen && { issuer: seen.issuer.O, until: seen.valid_to });
  });
  socket.on("error", () => resolve(null));
  socket.on("timeout", () => { socket.destroy(); resolve(null); });
});

async function create(slug, model, ram) {
  const from = Date.now();
  const at = () => ((Date.now() - from) / 1000).toFixed(1);
  const made = await call("POST", sites, {
    slug, stack: "image", source: { kind: "registre", repository: model, tag: TAG }, port: 8080, instances: 1, database: "none",
    pricing: { plan: "shared", price_grid_version: plan.version, quantities_milli_units: { cpu: steps.cpu[0], ram, disk: steps.disk[0], db: 0 }, instances: 1 },
  });
  if (made.status !== 201) return { slug, refused: made.error?.code, missing: made.error?.details?.missing_cents, bad: `creation ${made.status} ${made.error?.code} ${made.error?.message}` };
  const line = { slug, accepted: at() };
  while (Date.now() - from < 10 * 60_000) {
    await wait(1000);
    line.domain ??= (await call("GET", `${sites}/${slug}`)).data?.domain;
    if (!line.domain) continue;
    if (!line.certificate) {
      const good = await certificate(line.domain);
      if (good) Object.assign(line, { certificate: at(), issuer: good.issuer });
      continue;
    }
    const page = await fetch(`https://${line.domain}/`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (page?.ok) return { ...line, page: at(), plain: (await fetch(`http://${line.domain}/`, { redirect: "manual" }).catch(() => ({ status: 0 }))).status };
  }
  return { ...line, bad: "no page after ten minutes" };
}
/** Another site of ours, that must not feel anything. */
const WITNESS = `https://${(await call("GET", `${sites}/gh-static-nginx`)).data.domain}/`;
const visits = { good: 0, bad: [], slowest: 0 };
let isOver = false;
const visitor = (async () => {
  while (!isOver) {
    const from = Date.now();
    const status = await fetch(WITNESS, { signal: AbortSignal.timeout(20_000) }).then((response) => response.status, (error) => error.name);
    visits.slowest = Math.max(visits.slowest, Date.now() - from);
    if (status === 200) visits.good++; else visits.bad.push(`${new Date().toISOString().slice(11, 19)} ${status}`);
    await wait(1000);
  }
})();
const models = ["gh-static-nginx", "gh-go-small"];
const seen = await Promise.all(Array.from({ length: 10 }, (_, n) => create(`essai-dizaine-${n + 1}`, models[n % 2], steps.ram[0])));
/** Whoever is refused for the money asks again alone: a balance gives the same answer to one as to ten. */
for (const [n, line] of seen.entries()) {
  if (line.refused === "PAYMENT_REQUIRED") seen[n] = { alone: true, together: { refused: line.refused, missing: line.missing }, ...(await create(line.slug, models[n % 2], steps.ram[0])) };
}
isOver = true;
await visitor;
for (const line of seen) console.log(JSON.stringify(line));
console.log("witness", JSON.stringify(visits));
const isRed = seen.some((line) => line.bad) || visits.bad.length > 0;
console.log(isRed ? "RED" : "ALL GOOD");
process.exit(isRed ? 1 : 0);
