// Locks notes and pictures in the browser. The server only ever stores what comes out of here.
//   data key: random, one per person, encrypts everything
//   the server keeps the data key twice, wrapped: once by the password, once by the recovery code
const C = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', ROUNDS = 600000;
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));

const seal = async (key, bytes, about) => { const iv = rand(12), c = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(about) }, key, bytes)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o };
const unseal = async (key, u, about) => new Uint8Array(await C.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(about) }, key, u.subarray(12)));

const fromPassword = async (pw, salt, rounds) => C.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, await C.importKey('raw', enc.encode(pw.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const fromCode = async (code, salt) => C.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('rabbit-hole recovery') }, await C.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
export const tidyCode = s => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
const newCode = () => [...rand(32)].map(b => ABC[b & 31]).join('');
export const showCode = c => c.match(/.{4}/g).join('-');

const wrapPw = async (me, raw, pw) => { const salt = rand(16); return { ps: b64(salt), pi: ROUNDS, pw: b64(await seal(await fromPassword(pw, salt, ROUNDS), raw, 'pw:' + me)) } };
const wrapCode = async (me, raw, code) => { const salt = rand(16); return { rs: b64(salt), rw: b64(await seal(await fromCode(code, salt), raw, 'code:' + me)) } };
export const create = async (me, pw) => { const raw = rand(32), code = newCode(); return { raw, code, data: { v: 1, ...await wrapPw(me, raw, pw), ...await wrapCode(me, raw, code) } } };
export const openWithPassword = async (me, d, pw) => { try { return await unseal(await fromPassword(pw, un64(d.ps), Math.max(100000, Math.min(5e6, +d.pi || ROUNDS))), un64(d.pw), 'pw:' + me) } catch { return null } };
export const openWithCode = async (me, d, code) => { try { return await unseal(await fromCode(tidyCode(code), un64(d.rs)), un64(d.rw), 'code:' + me) } catch { return null } };
export const changePassword = async (me, d, raw, pw) => ({ ...d, ...await wrapPw(me, raw, pw) });
export const changeCode = async (me, d, raw) => { const code = newCode(); return { code, data: { ...d, ...await wrapCode(me, raw, code) } } };

// The working key stays on this device, in a form the browser will use but never hand back.
let key = null, owner = '';
const store = (mode, fn) => new Promise((y, n) => { const o = indexedDB.open('rabbit-vault', 1); o.onupgradeneeded = () => o.result.createObjectStore('k'); o.onerror = () => n(o.error); o.onsuccess = () => { const t = o.result.transaction('k', mode), r = fn(t.objectStore('k')); t.oncomplete = () => { o.result.close(); y(r?.result) }; t.onerror = t.onabort = () => { o.result.close(); n(t.error) } } });
export const use = async (me, raw) => { key = await C.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); owner = me; await store('readwrite', s => s.put(key, me)).catch(() => {}) };
export const resume = async me => { key = await store('readonly', s => s.get(me)).catch(() => null) || null; owner = me; return !!key };
export const forget = async () => { key = null; await store('readwrite', s => s.clear()).catch(() => {}) };

// Each note is tied to its owner, its id and its version, so rows cannot be swapped around.
export const lockNote = async (id, n) => { const { x, ...rest } = n; return { x, e: b64(await seal(key, enc.encode(JSON.stringify(rest)), `note:${owner}:${id}:${x}`)) } };
export const openNote = async (id, v) => ({ ...JSON.parse(dec.decode(await unseal(key, un64(v.e), `note:${owner}:${id}:${v.x}`))), x: v.x });

const MAGIC = enc.encode('RHN1');
export const isLocked = u => MAGIC.every((b, i) => u[i] === b);
export const lockPic = async u => { const c = await seal(key, u, 'pic:' + owner), o = new Uint8Array(4 + c.length); o.set(MAGIC); o.set(c, 4); return o };
export const openPic = u => unseal(key, u.subarray(4), 'pic:' + owner);
export const picType = u => { const s = String.fromCharCode(...u.subarray(0, 12)); return s.startsWith('\x89PNG') ? 'image/png' : s.startsWith('\xff\xd8\xff') ? 'image/jpeg' : s.startsWith('GIF8') ? 'image/gif' : s.startsWith('RIFF') && s.slice(8) === 'WEBP' ? 'image/webp' : null };
