import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { fail, reply, who } from "../../lib/http.mts";

const db = getDatabase();
const B64 = /^[A-Za-z0-9+/]{16,200}={0,2}$/;

/** The wrapped key. `rev` stops one device from overwriting a key another device just changed. */
export default async (req: Request) => {
  const me = await who(req);
  if (me instanceof Response) return me;
  if (req.method === "GET") {
    const row = (await db.pool.query("SELECT data, rev FROM vaults WHERE user_id = $1", [me.id])).rows[0];
    return reply({ data: row?.data ?? null, rev: row?.rev ?? 0 });
  }
  const { data: d, rev } = (await req.json().catch(() => ({}))) as any;
  if (!d || !Number.isInteger(rev) || d.v !== 1 || !Number.isInteger(d.pi) || ![d.ps, d.pw, d.rs, d.rw].every((s) => typeof s === "string" && B64.test(s))) return fail(400, "bad_key");
  const data = JSON.stringify({ v: 1, pi: d.pi, ps: d.ps, pw: d.pw, rs: d.rs, rw: d.rw });
  const r = rev === 0
    ? await db.pool.query("INSERT INTO vaults (user_id, data, rev) VALUES ($1, $2::jsonb, 1) ON CONFLICT DO NOTHING", [me.id, data])
    : await db.pool.query("UPDATE vaults SET data = $2::jsonb, rev = rev + 1 WHERE user_id = $1 AND rev = $3", [me.id, data, rev]);
  return r.rowCount ? reply({ ok: true, rev: rev + 1 }) : fail(409, "changed");
};

export const config: Config = { path: "/api/vault", method: ["GET", "PUT"], rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 60 } };
