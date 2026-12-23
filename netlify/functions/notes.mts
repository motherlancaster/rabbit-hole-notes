import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { fail, reply, who } from "../../lib/http.mts";

const db = getDatabase();
const MAX_NOTES = 40000;
const ID = /^[a-z0-9]{1,40}$/;

const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v.replaceAll("\u0000", "") : null);
const bit = (v: unknown) => (v ? 1 : 0);

/** Rebuild a note field by field, so only known shapes are ever stored. */
function note(v: any, x: number) {
  const p = str(v.p, 40), o = str(v.o, 2000), t = str(v.t, 200_000), k = str(v.k ?? "", 12);
  if (p === null || o === null || t === null || k === null) return null;
  const im = (Array.isArray(v.im) ? v.im : []).slice(0, 200)
    .filter((i: any) => typeof i?.i === "string" && /^[a-f0-9-]{36}$/.test(i.i))
    .map((i: any) => ({ i: i.i, w: ["s", "m", "l"].includes(i.w) ? i.w : "m" }));
  return { p, o, t, k, c: bit(v.c), d: bit(v.d), h: bit(v.h), im, x, ...(v.v ? { v: 1 } : {}) };
}

export default async (req: Request) => {
  const me = await who(req);
  if (me instanceof Response) return me;

  if (req.method === "GET") {
    const since = Math.max(0, Number(new URL(req.url).searchParams.get("since")) || 0);
    const { rows } = await db.pool.query(
      "SELECT id, data, x, seq FROM notes WHERE user_id = $1 AND seq > $2 ORDER BY seq LIMIT 3000", [me.id, since]);
    const n: Record<string, unknown> = {};
    let seq = since, size = 0, sent = 0;
    for (const r of rows) {
      const v = r.data ?? { gone: Number(r.x) };
      size += JSON.stringify(v).length;
      if (sent && size > 3_000_000) break;
      n[r.id] = v; seq = Number(r.seq); sent++;
    }
    const look = (await db.pool.query("SELECT data, x FROM looks WHERE user_id = $1", [me.id])).rows[0];
    return reply({ n, seq, more: sent < rows.length || rows.length === 3000, look: look?.data ?? null, lookX: Number(look?.x ?? 0) });
  }

  const raw = await req.text();
  if (raw.length > 5_000_000) return fail(413, "too_large");
  let body: any;
  try { body = JSON.parse(raw); } catch { return fail(400, "bad_json"); }
  const latest = Date.now() + 86_400_000, list: { id: string; d: unknown; x: number }[] = [];
  for (const [id, v] of Object.entries<any>(body?.n ?? {})) {
    const x = Math.min(latest, Math.floor(Number(v?.gone ?? v?.x)));
    if (!ID.test(id) || !Number.isFinite(x)) return fail(400, "bad_note");
    const d = v.gone ? null : note(v, x);
    if (d === null && !v.gone) return fail(400, "bad_note");
    list.push({ id, d, x });
  }
  const look = body?.look && typeof body.look === "object" && !Array.isArray(body.look) ? JSON.stringify(body.look) : null;
  if (list.length > 1000 || (look && look.length > 2000)) return fail(413, "too_large");

  const c = await db.pool.connect();
  try {
    await c.query("BEGIN");
    // one writer at a time per person, so seq only ever grows from a reader's point of view
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [me.id]);
    if (list.some((l) => l.d)) {
      const { rows } = await c.query("SELECT count(*)::int AS n FROM notes WHERE user_id = $1 AND data IS NOT NULL", [me.id]);
      if (rows[0].n + list.filter((l) => l.d).length > MAX_NOTES + 1000) { await c.query("ROLLBACK"); return fail(507, "full"); }
    }
    if (list.length) await c.query(
      `INSERT INTO notes (user_id, id, data, x, seq)
       SELECT $1, r->>'id', NULLIF(r->'d', 'null'::jsonb), (r->>'x')::bigint, nextval('note_seq')
       FROM jsonb_array_elements($2::jsonb) r
       ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data, x = excluded.x, seq = excluded.seq
       WHERE excluded.x > notes.x`, [me.id, JSON.stringify(list)]);
    if (look) await c.query(
      `INSERT INTO looks (user_id, data, x) VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, x = GREATEST(excluded.x, looks.x + 1)`, [me.id, look, Date.now()]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
  return reply({ ok: true });
};

export const config: Config = {
  path: "/api/notes",
  method: ["GET", "PUT"],
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 240 },
};
