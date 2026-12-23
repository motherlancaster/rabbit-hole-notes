import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { fail, reply, who } from "../../lib/http.mts";

const db = getDatabase();
const MAX_BYTES = 200_000_000;

/** Trust the bytes, not the label the browser sent. */
function kind(b: Uint8Array) {
  const s = String.fromCharCode(...b.slice(0, 12));
  if (s.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (s.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (s.startsWith("GIF87a") || s.startsWith("GIF89a")) return "image/gif";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "image/webp";
  return null;
}

export default async (req: Request, context: Context) => {
  const me = await who(req);
  if (me instanceof Response) return me;
  const store = getStore({ name: "pics", consistency: "strong" });

  if (req.method === "GET") {
    const id = context.params.id ?? "";
    const { rows } = await db.pool.query("SELECT type FROM pics WHERE id = $1 AND user_id = $2", [id, me.id]);
    const data = rows[0] && (await store.get(`${me.id}/${id}`, { type: "arrayBuffer" }));
    if (!data) return fail(404, "missing");
    return new Response(data, { headers: {
      "content-type": rows[0].type, "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'", "cache-control": "private, max-age=31536000, immutable", vary: "cookie",
    } });
  }

  const data = await req.arrayBuffer();
  if (data.byteLength > 4_200_000) return fail(413, "too_large");
  const type = kind(new Uint8Array(data));
  if (!type) return fail(415, "type");
  const used = await db.pool.query("SELECT COALESCE(sum(size), 0)::bigint AS n FROM pics WHERE user_id = $1", [me.id]);
  if (Number(used.rows[0].n) + data.byteLength > MAX_BYTES) return fail(507, "full");
  const id = crypto.randomUUID();
  await store.set(`${me.id}/${id}`, data);
  await db.pool.query("INSERT INTO pics (id, user_id, type, size) VALUES ($1, $2, $3, $4)", [id, me.id, type, data.byteLength]);
  return reply({ id }, 201);
};

export const config: Config = { path: ["/api/pics", "/api/pics/:id"], method: ["GET", "POST"] };
