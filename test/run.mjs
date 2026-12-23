// End-to-end check: real functions + real Postgres; login and picture storage are stand-ins.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
import { build } from "esbuild"; import { NetlifyDB } from "@netlify/database-dev";
const { chromium } = createRequire(import.meta.url)("playwright");
const tmp = fs.mkdtempSync(path.join(process.cwd(), ".netlify-test-"));
const db = new NetlifyDB(); process.env.NETLIFY_DB_URL = await db.start(); process.env.NETLIFY_DB_DRIVER ??= "server";
await db.applyMigrations("./netlify/database/migrations");
globalThis.T = { user: null, blobs: new Map(), deleted: [] };
fs.writeFileSync(tmp + "/id.js", "export const getUser=async()=>T.user;export const admin={deleteUser:async i=>{T.deleted.push(i)}}");
fs.writeFileSync(tmp + "/blobs.js", "export const getStore=()=>({get:async k=>T.blobs.get(k)??null,set:async(k,v)=>{T.blobs.set(k,v)},delete:async k=>{T.blobs.delete(k)},list:async({prefix})=>({blobs:[...T.blobs.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})})");
fs.writeFileSync(tmp + "/auth.js", `const g=()=>{const m=/nf_jwt=([^;]+)/.exec(document.cookie);return m?{id:m[1],email:m[1]+'@example.com'}:null};export const getUser=async()=>g(),refreshSession=async()=>null,getSettings=async()=>({}),handleAuthCallback=async()=>null,onAuthChange=()=>{};
export const login=async(e,p)=>{if(p!=='password1')throw Object.assign(new Error('invalid_grant'),{status:400});document.cookie='nf_jwt='+e.split('@')[0]+';path=/';return g()},signup=async()=>({}),logout=async()=>{document.cookie='nf_jwt=;path=/;max-age=0'},requestPasswordRecovery=async()=>{},updateUser=async()=>g(),acceptInvite=async()=>g();`);
const F = {};
for (const f of ["notes", "pics", "account"]) { await build({ entryPoints: [`netlify/functions/${f}.mts`], bundle: true, platform: "node", format: "esm", outfile: `${tmp}/${f}.mjs`, external: ["@netlify/database"], alias: { "@netlify/identity": tmp + "/id.js", "@netlify/blobs": tmp + "/blobs.js" } }); F[f] = (await import(pathToFileURL(`${tmp}/${f}.mjs`))).default; }
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", outfile: tmp + "/app.js", alias: { "@netlify/identity": tmp + "/auth.js" } });
const csp = /Content-Security-Policy = "(.*)"/.exec(fs.readFileSync("netlify.toml", "utf8"))[1];
let q = Promise.resolve();
const srv = http.createServer((rq, rs) => { const ch = []; rq.on("data", c => ch.push(c)); rq.on("end", () => { q = q.then(async () => { try {
  const u = new URL(rq.url, `http://${rq.headers.host}`); const m = /^\/api\/(\w+)(?:\/(.+))?$/.exec(u.pathname);
  if (m) { const j = /nf_jwt=([^;]+)/.exec(rq.headers.cookie || ""); T.user = j ? { id: j[1] } : null; const body = Buffer.concat(ch);
    const r = await F[m[1]](new Request(u, { method: rq.method, headers: rq.headers, body: body.length ? body : undefined }), { params: { id: m[2] } }); rs.writeHead(r.status, Object.fromEntries(r.headers)); return rs.end(Buffer.from(await r.arrayBuffer())); }
  const n = u.pathname === "/" ? "index.html" : u.pathname.slice(1), f = n === "app.js" ? tmp + "/app.js" : "public/" + n;
  rs.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml" }[n.split(".").pop()], "content-security-policy": csp }); rs.end(fs.readFileSync(f));
} catch (e) { console.log("SERVER", e); rs.writeHead(500); rs.end("{}"); } }); }); });
await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}`;
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n, c ? "" : x ?? ""); };
const b = await chromium.launch();
const dev = async (email, vp) => { const c = await b.newContext({ viewport: vp || { width: 1100, height: 760 }, acceptDownloads: true }); await c.route(/fonts\./, r => r.abort()); const p = await c.newPage(); p.on("pageerror", e => { bad++; console.log("PAGEERR", e.stack); }); p.on("console", m => /Content Security/.test(m.text()) && (bad++, console.log("CSP", m.text()))); await p.goto(base); await p.waitForSelector("#g-form"); if (email) { await p.fill("#g-email", email); await p.fill("#g-pass", "password1"); await p.click("#g-go"); await p.waitForSelector("#list li"); } return p; };
const text = p => p.evaluate(() => [...document.querySelectorAll("#list li")].map(l => l._tx.textContent.replace(/\u200b/g, "")).join("|"));
const saved = p => p.waitForFunction(() => document.getElementById("save").textContent === "Saved", null, { timeout: 8000 });
try {
  const a = await dev("ann@example.com"), ty = async (p, ...l) => { for (const s of l) s[0] === "{" ? await p.keyboard.press(s.slice(1)) : await p.keyboard.type(s); };
  await ty(a, "canoe", "{Enter", "{Tab", "whose?", "{Enter", "lake"); await saved(a); ok("types and saves", (await text(a)) === "My brain dump|canoe|whose?|lake", await text(a));
  const a2 = await dev("ann@example.com", { width: 390, height: 800 }); ok("second device sees it", (await text(a2)) === (await text(a)), await text(a2));
  await a2.locator("#list .tx").last().click(); await ty(a2, "{End", " at dawn"); await saved(a2); await a.evaluate(() => dispatchEvent(new Event("focus"))); await a.waitForTimeout(400); ok("edit comes back to first device", /lake at dawn/.test(await text(a)), await text(a));
  await a.locator("#list .tx", { hasText: "whose?" }).click(); await a.click("#f-del"); await saved(a); await a2.evaluate(() => dispatchEvent(new Event("focus"))); await a2.waitForTimeout(400); ok("delete syncs", !/whose/.test(await text(a2)), await text(a2));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
  await a.locator("#list .tx", { hasText: "canoe" }).click(); await a.setInputFiles("#pic", { name: "x.png", mimeType: "image/png", buffer: png }).catch(() => {}); 
  await a.evaluate(() => document.getElementById("f-pic").click()); await a.setInputFiles("#pic", { name: "x.png", mimeType: "image/png", buffer: png }); await a.waitForSelector('.ims img[src^="/api/pics/"]'); await saved(a);
  const src = await a.getAttribute('.ims img[src^="/api/pics/"]', "src"); ok("picture shows", await a.evaluate(() => document.querySelector(".ims img").decode().then(() => true, () => false)));
  const z = await dev("zed@example.com"); ok("other person starts empty", (await text(z)) === "My brain dump|", await text(z));
  ok("other person cannot open her picture", (await z.evaluate(s => fetch(s).then(r => r.status), src)) === 404);
  ok("other person's data has none of hers", !/canoe/.test(await z.evaluate(() => fetch("/api/notes?since=0").then(r => r.text()))));
  const raw = (m, u, h, d) => fetch(base + u, { method: m, headers: h, body: d }).then(r => r.status);
  ok("logged out is refused", (await raw("GET", "/api/notes")) === 401); ok("foreign site is refused", (await raw("PUT", "/api/notes", { cookie: "nf_jwt=ann", origin: "https://evil.test" }, "{}")) === 403);
  ok("fake picture is refused", (await raw("POST", "/api/pics", { cookie: "nf_jwt=ann", origin: base, "content-type": "image/png" }, "<svg onload=1>")) === 415);
  ok("junk note is refused", (await raw("PUT", "/api/notes", { cookie: "nf_jwt=ann", origin: base }, '{"n":{"a":{"t":5,"x":1}}}')) === 400);
  await a.context().setOffline(true); await a.locator("#list .tx").last().click(); await ty(a, "{End", " OFFLINE"); await a.waitForTimeout(1500); ok("offline is reported", /Not saved/.test(await a.textContent("#save"))); await a.context().setOffline(false); await a.reload(); await a.waitForSelector("#list li"); await saved(a); ok("offline edit survives a reload", /OFFLINE/.test(await text(a)), await text(a));
  await a.click("#look"); await a.click("[data-v=lilac]"); await saved(a); await a2.reload(); await a2.waitForSelector("#list li"); await a2.waitForTimeout(300); ok("look follows her", (await a2.evaluate(() => document.documentElement.style.getPropertyValue("--bg"))) === "#d9c8ff"); await a.click("#lookp [data-x]");
  await a.locator("#list .tx").last().click(); await a.evaluate(() => { const d = new DataTransfer(); d.setData("text/plain", Array.from({ length: 4000 }, (_, i) => "- row " + i).join("\n")); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }); await a.waitForTimeout(500); await saved(a);
  await a2.reload(); await a2.waitForFunction(() => document.querySelectorAll("#list li").length > 4000, null, { timeout: 20000 }); ok("4000 notes load across pages", true);
  await a.click("#more"); const [dl] = await Promise.all([a.waitForEvent("download"), a.click("#m-bak")]); const f = os.tmpdir() + "/rabbit-hole-backup.json"; await dl.saveAs(f);
  await z.click("#more"); await z.setInputFiles("#imp", f); await z.waitForSelector('.ims img[src^="/api/pics/"]', { timeout: 20000 }); await saved(z); ok("backup restores with picture", /canoe/.test(await text(z)) && !/My brain dump\|\|/.test(await text(z)), (await text(z)).slice(0, 120));
  await z.click("#more"); await z.click("#m-bye"); await z.click("#m-bye"); await z.waitForSelector("#gate:not([hidden])", { timeout: 9000 }); ok("account erased, hers intact", T.deleted.join() === "zed" && ![...T.blobs.keys()].some(k => k.startsWith("zed/")) && [...T.blobs.keys()].some(k => k.startsWith("ann/")));
  await z.fill("#g-email", "a@b.co"); await z.fill("#g-pass", "nope"); await z.click("#g-go"); await z.waitForTimeout(300); ok("wrong password message", /do not match/.test(await z.textContent("#g-msg")));
  if (process.env.SHOTS) { await z.screenshot({ path: process.env.SHOTS + "/g1.png" }); await z.setViewportSize({ width: 390, height: 780 }); await z.click("#g-swap"); await z.screenshot({ path: process.env.SHOTS + "/g2.png" }); }
} catch (e) { bad++; console.log("CRASH", e); }
await b.close(); srv.close(); fs.rmSync(tmp, { recursive: true }); console.log(bad ? `${bad} problem(s)` : "all good"); process.exit(bad ? 1 : 0);
