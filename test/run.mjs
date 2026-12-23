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
export const login=async(e,p)=>{if(!/^password[12]$/.test(p))throw Object.assign(new Error('invalid_grant'),{status:400});document.cookie='nf_jwt='+e.split('@')[0]+';path=/';return g()},signup=async()=>({}),logout=async()=>{document.cookie='nf_jwt=;path=/;max-age=0'},requestPasswordRecovery=async()=>{},updateUser=async()=>g(),acceptInvite=async()=>g();`);
const F = {};
for (const f of ["notes", "pics", "account", "vault"]) { await build({ entryPoints: [`netlify/functions/${f}.mts`], bundle: true, platform: "node", format: "esm", outfile: `${tmp}/${f}.mjs`, external: ["@netlify/database"], alias: { "@netlify/identity": tmp + "/id.js", "@netlify/blobs": tmp + "/blobs.js" } }); F[f] = (await import(pathToFileURL(`${tmp}/${f}.mjs`))).default; }
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", outfile: tmp + "/app.js", alias: { "@netlify/identity": tmp + "/auth.js" } });
const { default: pgm } = await import("pg"); const pg = new pgm.Pool({ connectionString: process.env.NETLIFY_DB_URL });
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
const codes = {};
const enter = async (p, pw) => { await p.fill("#g-pass", pw); await p.click("#g-go"); await p.waitForSelector("#g-code:not([hidden]), #list li, #g-over:not([hidden])"); if (await p.isVisible("#g-code")) { codes.last = await p.textContent("#gc-code"); await p.check("#gc-ok"); await p.click("#gc-go"); } if (!(await p.isVisible("#g-over"))) await p.waitForSelector("#list li"); };
const dev = async (email, vp) => { const c = await b.newContext({ viewport: vp || { width: 1100, height: 760 }, acceptDownloads: true }); await c.route(/fonts\./, r => r.abort()); const p = await c.newPage(); p.on("pageerror", e => { bad++; console.log("PAGEERR", e.stack); }); p.on("console", m => /Content Security/.test(m.text()) && (bad++, console.log("CSP", m.text()))); await p.goto(base); await p.waitForSelector("#g-form"); if (email) { await p.fill("#g-email", email); await enter(p, "password1"); } return p; };
const text = p => p.evaluate(() => [...document.querySelectorAll("#list li")].map(l => l._tx.textContent.replace(/\u200b/g, "")).join("|"));
const saved = p => p.waitForFunction(() => document.getElementById("save").textContent === "Saved", null, { timeout: 8000 });
try {
  const a = await dev("ann@example.com"); codes.ann = codes.last; const ty = async (p, ...l) => { for (const s of l) s[0] === "{" ? await p.keyboard.press(s.slice(1)) : await p.keyboard.type(s); };
  await ty(a, "canoe", "{Enter", "{Tab", "whose?", "{Enter", "lake"); await saved(a); ok("types and saves", (await text(a)) === "My brain dump|canoe|whose?|lake", await text(a));
  const a2 = await dev("ann@example.com", { width: 390, height: 800 }); ok("second device sees it", (await text(a2)) === (await text(a)), await text(a2));
  await a2.locator("#list .tx").last().click(); await ty(a2, "{End", " at dawn"); await saved(a2); await a.evaluate(() => dispatchEvent(new Event("focus"))); await a.waitForTimeout(400); ok("edit comes back to first device", /lake at dawn/.test(await text(a)), await text(a));
  await a.locator("#list .tx", { hasText: "whose?" }).click(); await a.click("#f-del"); await saved(a); await a2.evaluate(() => dispatchEvent(new Event("focus"))); await a2.waitForTimeout(400); ok("delete syncs", !/whose/.test(await text(a2)), await text(a2));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
  await a.locator("#list .tx", { hasText: "canoe" }).click(); await a.setInputFiles("#pic", { name: "x.png", mimeType: "image/png", buffer: png }).catch(() => {}); 
  await a.evaluate(() => document.getElementById("f-pic").click()); await a.setInputFiles("#pic", { name: "x.png", mimeType: "image/png", buffer: png }); await a.waitForSelector('.ims img[src^="blob:"]:not([alt*=being])'); await saved(a);
  const src = "/api/pics/" + [...T.blobs.keys()].find(k => k.startsWith("ann/")).slice(4); ok("picture shows", await a.evaluate(() => document.querySelector(".ims img").decode().then(() => true, () => false)));
  const z = await dev("zed@example.com"); ok("other person starts empty", (await text(z)) === "My brain dump|", await text(z));
  ok("other person cannot open her picture", (await z.evaluate(s => fetch(s).then(r => r.status), src)) === 404);
  ok("other person's data has none of hers", !/canoe/.test(await z.evaluate(() => fetch("/api/notes?v=2&since=0").then(r => r.text()))));
  const raw = (m, u, h, d) => fetch(base + u, { method: m, headers: h, body: d }).then(r => r.status);
  ok("logged out is refused", (await raw("GET", "/api/notes")) === 401); ok("foreign site is refused", (await raw("PUT", "/api/notes", { cookie: "nf_jwt=ann", origin: "https://evil.test" }, "{}")) === 403);
  ok("fake picture is refused", (await raw("POST", "/api/pics", { cookie: "nf_jwt=ann", origin: base, "content-type": "image/png" }, "<svg onload=1>")) === 415);
  ok("junk note is refused", (await raw("PUT", "/api/notes?v=2", { cookie: "nf_jwt=ann", origin: base }, '{"n":{"a":{"t":"readable","p":"root","o":"V","x":1}}}')) === 400);
  ok("page from before the change must reload", (await raw("GET", "/api/notes?since=0", { cookie: "nf_jwt=ann" })) === 409);
  const look = async who => JSON.stringify([await pg.query("SELECT * FROM notes WHERE user_id=$1", [who]), await pg.query("SELECT * FROM vaults WHERE user_id=$1", [who]), await pg.query("SELECT * FROM pics WHERE user_id=$1", [who])].map(r => r.rows)) + [...T.blobs].filter(([k]) => k.startsWith(who + "/")).map(([, v]) => Buffer.from(v).toString("latin1")).join();
  const leak = s => /canoe|whose\?|at dawn|brain dump|IHDR|password1/.exec(s)?.[0];
  const seenByOwner = await look("ann"); ok("owner sees nothing readable in the database or storage", seenByOwner.length > 500 && !leak(seenByOwner) && !seenByOwner.includes(codes.ann), leak(seenByOwner));
  await a.context().setOffline(true); await a.locator("#list .tx").last().click(); await ty(a, "{End", " OFFLINE"); await a.waitForTimeout(1500); ok("offline is reported", /Not saved/.test(await a.textContent("#save"))); await a.context().setOffline(false); await a.reload(); await a.waitForSelector("#list li"); await saved(a); ok("offline edit survives a reload", /OFFLINE/.test(await text(a)), await text(a));
  await a.click("#look"); await a.click("[data-v=lilac]"); await saved(a); await a2.reload(); await a2.waitForSelector("#list li"); await a2.waitForTimeout(300); ok("look follows her", (await a2.evaluate(() => document.documentElement.style.getPropertyValue("--bg"))) === "#d9c8ff"); await a.click("#lookp [data-x]");
  await a.locator("#list .tx").last().click(); await a.evaluate(() => { const d = new DataTransfer(); d.setData("text/plain", Array.from({ length: 4000 }, (_, i) => "- row " + i).join("\n")); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }); await a.waitForTimeout(500); await saved(a);
  await a2.reload(); await a2.waitForFunction(() => document.querySelectorAll("#list li").length > 4000, null, { timeout: 20000 }); ok("4000 notes load across pages", true);
  await a.click("#more"); const [dl] = await Promise.all([a.waitForEvent("download"), a.click("#m-bak")]); const f = os.tmpdir() + "/rabbit-hole-backup.json"; await dl.saveAs(f);
  await z.click("#more"); await z.setInputFiles("#imp", f); await z.waitForSelector('.ims img[src^="blob:"]:not([alt*=being])', { timeout: 20000 }); await saved(z); ok("backup restores with picture", /canoe/.test(await text(z)) && !/My brain dump\|\|/.test(await text(z)), (await text(z)).slice(0, 120));
  await z.click("#more"); await z.click("#m-bye"); await z.click("#m-bye"); await z.waitForSelector("#gate:not([hidden])", { timeout: 9000 }); ok("account erased, hers intact", T.deleted.join() === "zed" && ![...T.blobs.keys()].some(k => k.startsWith("zed/")) && [...T.blobs.keys()].some(k => k.startsWith("ann/")));
  // someone whose notes and picture were saved before locking existed
  await pg.query(`INSERT INTO notes SELECT 'old', v->>'id', v->'d', 5, nextval('note_seq') FROM jsonb_array_elements($1::jsonb) v`, [JSON.stringify([{ id: "root", d: { p: "", o: "V", t: "My brain dump", k: "", c: 0, d: 0, h: 0, im: [], x: 5, v: 1 } }, { id: "nmain", d: { p: "root", o: "V", t: "old secret", k: "", c: 0, d: 0, h: 0, im: [{ i: "11111111-1111-4111-8111-111111111111", w: "l" }], x: 5 } }, { id: "nb", d: { p: "nmain", o: "V", t: "older <b>secret</b>", k: "red", c: 0, d: 1, h: 0, im: [], x: 5 } }])]);
  for (const i of ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"]) { await pg.query("INSERT INTO pics (id,user_id,type,size) VALUES ($1,'old','image/png',70)", [i]); T.blobs.set("old/" + i, new Uint8Array(png).buffer); }
  const o = await dev("old@example.com"); codes.old = codes.last; await o.waitForFunction(() => /now locked/.test(document.getElementById("toast").textContent), null, { timeout: 15000 });
  const after = await look("old"); ok("old notes get locked, originals removed", !/secret|IHDR|11111111|22222222/.test(after) && (await pg.query("SELECT 1 FROM pics WHERE user_id='old'")).rowCount === 1, after.slice(0, 300));
  await o.reload(); await o.waitForSelector('.ims img[src^="blob:"]'); ok("and still read right after a reload, no password", (await text(o)) === "old secret|older secret" && await o.isVisible("#list li.done b"), await text(o));
  const w = await dev(); await w.fill("#g-email", "old@example.com"); await enter(w, "password2"); ok("after a password reset, asks for the code", await w.isVisible("#g-over"));
  await w.fill("#g-pass", "WRONG-CODE"); await w.click("#g-go"); await w.waitForFunction(() => /did not open/.test(document.getElementById("g-msg").textContent)); ok("wrong code refused", true);
  await w.fill("#g-pass", codes.old.toLowerCase().replaceAll("-", " ")); await w.click("#g-go"); await w.waitForSelector("#list li"); ok("recovery code opens the notes", (await text(w)) === "old secret|older secret", await text(w));
  const w2 = await dev(); await w2.fill("#g-email", "old@example.com"); await enter(w2, "password2"); ok("new password works from then on", (await text(w2)) === "old secret|older secret");
  await w2.click("#more"); await w2.click("#m-code"); await w2.fill("#g-pass", "password2"); await w2.click("#g-go"); await w2.waitForSelector("#g-code:not([hidden])"); if (process.env.SHOTS) await w2.screenshot({ path: process.env.SHOTS + "/code.png" }); const nc = await w2.textContent("#gc-code"); await w2.check("#gc-ok"); await w2.click("#gc-go"); await w2.waitForSelector("#gate", { state: "hidden" }); ok("new recovery code, still in the notes", nc !== codes.old && (await text(w2)) === "old secret|older secret");
  await w2.click("#more"); await w2.click("#m-out"); await w2.waitForSelector("#gate:not([hidden])"); await w2.fill("#g-email", "old@example.com"); await enter(w2, "password1"); await w2.fill("#g-pass", codes.old); await w2.click("#g-go"); await w2.waitForFunction(() => /did not open/.test(document.getElementById("g-msg").textContent)); ok("old recovery code is dead", true);
  await w2.click("#g-over"); await w2.click("#g-over"); await w2.waitForSelector("#g-code:not([hidden])"); await w2.check("#gc-ok"); await w2.click("#gc-go"); await w2.waitForSelector("#list li"); ok("start over gives an empty notebook, keeps the login", (await text(w2)) === "My brain dump|" && !T.deleted.includes("old"), await text(w2));
  const s = await dev(); await s.evaluate(() => { document.cookie = "nf_jwt=ann;path=/"; }); await s.reload(); await s.waitForSelector("#gate:not([hidden])"); ok("already logged in, new device: asks only for the password", /ann@example.com/.test(await s.textContent("#g-msg")) && !(await s.isVisible("#g-email"))); await enter(s, "password1"); ok("and then opens", /canoe/.test(await text(s)));
  await z.fill("#g-email", "a@b.co"); await z.fill("#g-pass", "nope"); await z.click("#g-go"); await z.waitForTimeout(300); ok("wrong password message", /do not match/.test(await z.textContent("#g-msg")));
  if (process.env.SHOTS) { await z.screenshot({ path: process.env.SHOTS + "/g1.png" }); await z.setViewportSize({ width: 390, height: 780 }); await z.click("#g-swap"); await z.screenshot({ path: process.env.SHOTS + "/g2.png" }); }
} catch (e) { bad++; console.log("CRASH", e); }
await b.close(); srv.close(); fs.rmSync(tmp, { recursive: true }); console.log(bad ? `${bad} problem(s)` : "all good"); process.exit(bad ? 1 : 0);
