// Creates three small sites at the same time, and times each step a customer waits for: the creation, the certificate, the first page.
import { connect } from "node:tls";
const key = process.env.ISDIAK_API_KEY;
const sites = "https://api.isdiak.cloud/hosting/v1/orgs/isdiak-cloud-csp/projects/proofs/resource-groups/proof-sites/webapps";
/** The commit whose images are all in the registry. */
const TAG = "2ee7993a8e4939332504c30f16956b65212882cf";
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
  if (made.status !== 201) return { slug, bad: `creation ${made.status} ${made.error?.code} ${made.error?.message}` };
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
const seen = await Promise.all([create("essai-trois-1", "gh-static-nginx", steps.ram[0]), create("essai-trois-2", "gh-go-small", steps.ram[0]), create("essai-trois-3", "gh-node-stream", 250)]);
for (const line of seen) console.log(JSON.stringify(line));
console.log(seen.some((line) => line.bad) ? "RED" : "ALL GOOD");
process.exit(seen.some((line) => line.bad) ? 1 : 0);
