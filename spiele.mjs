// Keeps the list of games on the two start pages equal to the Wirtshaus (its /spiele/ page), writes the sitemap and tells IndexNow
// what changed. Run by .github/workflows/spiele.yml once a week, or by hand: node spiele.mjs
import { readFileSync, writeFileSync } from "node:fs";

const SHOP = "https://binokel.tail108204.ts.net";
const HERE = "https://ascendancydota.github.io";
const KEY = "7c1f0b6e94d24a3f8b5de2a9c6037d18";
const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
};

const page = await get(`${SHOP}/spiele/`);
const games = [...page.matchAll(/<li><a href="(\/spiele\/[a-z0-9-]+\/)">.*?<span class="name"><img[^>]*>([^<]+)<\/span>/g)].map((m) => ({ href: m[1], name: m[2] }));
if (games.length < 20) throw new Error(`only ${games.length} games read – the page changed its markup?`);
games.sort((a, b) => a.name.localeCompare(b.name, "de"));
const urls = [...(await get(`${SHOP}/sitemap.xml`)).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SHOP, ""));
const list = (rows) => `<ul class="games">${rows.map((g) => `<li><a href="${SHOP}${g.href}">${g.name}</a></li>`).join("")}</ul>`;
// the English page links the English twins, by the title they carry
const en = [];
for (const u of urls.filter((x) => /^\/spiele\/[a-z0-9-]+\/en\/$/.test(x))) en.push({ href: u, name: (await get(SHOP + u)).match(/<h1[^>]*>(?:<img[^>]*>)?([^<]+)</)?.[1]?.trim() ?? u });
if (urls.includes("/pinochle")) en.push({ href: "/pinochle", name: "Pinochle" });
en.sort((a, b) => a.name.localeCompare(b.name, "en"));

let changed = [];
for (const [file, html] of [["index.html", list(games)], ["en.html", list(en)]]) {
  const old = readFileSync(file, "utf8");
  const neu = old.replace(/(<!-- spiele -->)[\s\S]*?(<!-- \/spiele -->)/, `$1${html}$2`);
  if (!neu.includes("<!-- spiele -->")) throw new Error(`${file}: the marks are missing`);
  if (neu !== old) (writeFileSync(file, neu), changed.push(file));
}
if (changed.length) {
  const day = new Date().toISOString().slice(0, 10), at = Object.fromEntries([...readFileSync("sitemap.xml", "utf8").matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)].map((m) => [m[1], m[2]]));
  for (const f of changed) at[f === "index.html" ? `${HERE}/` : `${HERE}/${f}`] = day;
  writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.entries(at).map(([u, d]) => `<url><loc>${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`);
  if (process.env.TELL) {
    const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ host: new URL(HERE).host, key: KEY, keyLocation: `${HERE}/${KEY}.txt`, urlList: changed.map((f) => (f === "index.html" ? `${HERE}/` : `${HERE}/${f}`)) }) }).catch((e) => ({ status: String(e) }));
    console.log("indexnow", r.status);
  }
}
console.log(`${games.length} games, ${en.length} English pages; changed: ${changed.join(", ") || "nothing"}`);
