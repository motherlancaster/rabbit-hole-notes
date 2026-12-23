import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { fail, reply, who } from "../../lib/http.mts";

const db = getDatabase();
const MAX_BYTES = 200_000_000;

/** Pictures are locked in the browser too; this marks the start of a locked one. */
const isLocked = (b: Uint8Array) => b.length > 32 && String.fromCharCode(...b.slice(0, 4)) === "RHN1";

export default async (req: Request, context: Context) => {
  const me = await who(req);
  if (me instanceof Response) return me;
  const store = getStore({ name: "pics", consistency: "strong" });

  if (req.method === "GET") {
    const id = context.params.id ?? "";
    if (!id) {
      const { rows } = await db.pool.query("SELECT id, type = 'locked' AS locked FROM pics WHERE user_id = $1", [me.id]);
      return reply({ pics: rows });
    }
    const { rows } = await db.pool.query("SELECT type FROM pics WHERE id = $1 AND user_id = $2", [id, me.id]);
    const data = rows[0] && (await store.get(`${me.id}/${id}`, { type: "arrayBuffer" }));
    if (!data) return fail(404, "missing");
    return new Response(data, { headers: {
      "content-type": "application/octet-stream", "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'", "cache-control": "private, max-age=31536000, immutable", vary: "cookie",
    } });
  }

  if (req.method === "DELETE") {
    const id = context.params.id ?? "";
    const { rows } = await db.pool.query("SELECT 1 FROM pics WHERE id = $1 AND user_id = $2", [id, me.id]);
    if (rows.length) {
      await store.delete(`${me.id}/${id}`);
      await db.pool.query("DELETE FROM pics WHERE id = $1 AND user_id = $2", [id, me.id]);
    }
    return reply({ ok: true });
  }

  const data = await req.arrayBuffer();
  if (data.byteLength > 4_200_000) return fail(413, "too_large");
  if (!isLocked(new Uint8Array(data))) return fail(415, "not_locked");
  const used = await db.pool.query("SELECT COALESCE(sum(size), 0)::bigint AS n FROM pics WHERE user_id = $1", [me.id]);
  if (Number(used.rows[0].n) + data.byteLength > MAX_BYTES) return fail(507, "full");
  const id = crypto.randomUUID();
  await store.set(`${me.id}/${id}`, data);
  await db.pool.query("INSERT INTO pics (id, user_id, type, size) VALUES ($1, $2, $3, $4)", [id, me.id, "locked", data.byteLength]);
  return reply({ id }, 201);
};

export const config: Config = { path: ["/api/pics", "/api/pics/:id"], method: ["GET", "POST", "DELETE"] };
