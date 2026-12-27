// Creates the trial site that takes too much, with a word that only this repository's secret can make.
import { createHmac } from "node:crypto";
const { ISDIAK_API_KEY: key, IMAGE_TAG: tag } = process.env;
const sites = "https://api.isdiak.cloud/hosting/v1/orgs/isdiak-cloud-csp/projects/proofs/resource-groups/proof-sites/webapps";
const word = createHmac("sha256", key).update("overflow-2712").digest("hex");
const call = async (method, url, body) => {
  const response = await fetch(url, { method, headers: { "X-Api-Key": key, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const answer = await response.json().catch(() => ({}));
  return { status: response.status, data: answer.data, error: answer.error };
};
const found = await call("GET", `${sites}/overflow-2712`);
if (found.status === 404) {
  const grid = (await (await fetch("https://api.isdiak.cloud/billing/v1/public/hosting-price-grid")).json()).data;
  const plan = grid.plan_versions.filter((version) => version.plan === "shared" && new Date(version.effective_from) <= new Date()).at(-1);
  const smallest = Object.fromEntries(plan.features.map((feature) => [feature.id, feature.steps_milli_units[0]]));
  const created = await call("POST", sites, {
    slug: "overflow-2712", stack: "image", source: { kind: "registre", repository: "overflow-2712", tag }, port: 8080, instances: 1, database: "none",
    env_vars: [{ name: "OVERFLOW_KEY", value: word, secret: true }],
    pricing: { plan: "shared", price_grid_version: plan.version, quantities_milli_units: { cpu: smallest.cpu, ram: smallest.ram, disk: smallest.disk, db: 0 }, instances: 1 },
  });
  if (created.status !== 201) throw new Error(`creation: ${created.status} ${created.error?.code} ${created.error?.message}`);
}
for (let i = 0; i < 100; i++) {
  const site = (await call("GET", `${sites}/overflow-2712`)).data;
  const page = site?.domain && await fetch(`https://${site.domain}/`).then((response) => response.ok && response.json()).catch(() => null);
  if (page) { console.log(`https://${site.domain}`, JSON.stringify(page)); process.exit(0); }
  await new Promise((resolve) => setTimeout(resolve, 3000));
}
throw new Error("the site does not answer after five minutes");
