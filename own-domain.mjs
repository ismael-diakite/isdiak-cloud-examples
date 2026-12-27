// Attaches a name of ours to a site that answers already, and times each step a customer waits for: the DNS, the certificate, the page.
import { connect } from "node:tls";
const { ISDIAK_API_KEY: key, SITE, NAMES } = process.env;
const site = `https://api.isdiak.cloud/hosting/v1/orgs/isdiak-cloud-csp/projects/proofs/resource-groups/proof-sites/webapps/${SITE}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: { "X-Api-Key": key, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const answer = await response.json().catch(() => ({}));
  return { status: response.status, data: answer.data ?? answer, error: answer.error };
}
const certificate = (host) => new Promise((resolve) => {
  const socket = connect({ host, port: 443, servername: host, timeout: 8000 }, () => {
    const seen = socket.authorized ? socket.getPeerCertificate() : null;
    socket.end();
    resolve(seen && seen.issuer.O);
  });
  socket.on("error", () => resolve(null));
  socket.on("timeout", () => { socket.destroy(); resolve(null); });
});
async function attach(name) {
  const from = Date.now();
  const at = () => ((Date.now() - from) / 1000).toFixed(0);
  const say = (...words) => console.log(new Date().toISOString().slice(11, 19), name, `${at()} s`, ...words);
  const made = await call("POST", `${site}/domains`, { name });
  say("attached", made.status, JSON.stringify(made.error ?? made.data));
  if (made.status >= 300 && made.error?.code !== "DOMAIN_ALREADY_ATTACHED") return false;
  let seen = "", asked = Date.now(), secured = false;
  while (Date.now() - from < 20 * 60_000) {
    await wait(3000);
    const list = await call("GET", `${site}/domains`);
    const mine = JSON.stringify((Array.isArray(list.data) ? list.data : list.data?.items ?? []).find((one) => one.name === name) ?? list.error ?? list.data);
    if (mine !== seen) say("state", (seen = mine));
    if (!secured) {
      const issuer = await certificate(name);
      if (issuer) { secured = true; say("good certificate from", issuer); }
      else if (Date.now() - asked > 65_000) { asked = Date.now(); const tried = await call("POST", `${site}/domains/${name}/verify`); say("verify", tried.status, tried.error?.code ?? "", tried.error?.message ?? ""); }
      continue;
    }
    const page = await fetch(`https://${name}/`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (page?.ok) { say("PAGE", (await page.text()).trim().slice(0, 120)); return true; }
  }
  say("no page after twenty minutes");
  return false;
}
const all = await Promise.all(NAMES.split(/\s+/).filter(Boolean).map(attach));
console.log(all.every(Boolean) ? "ALL GOOD" : "RED");
process.exit(all.every(Boolean) ? 0 : 1);
