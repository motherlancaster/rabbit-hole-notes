import type { Config } from "@netlify/functions";
import { admin } from "@netlify/identity";
import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { reply, who } from "../../lib/http.mts";

const db = getDatabase();

/** Erase one person: pictures, notes, settings, keys, then the login itself. Safe to retry. */
export default async (req: Request) => {
  const me = await who(req);
  if (me instanceof Response) return me;
  const store = getStore({ name: "pics", consistency: "strong" });
  const { blobs } = await store.list({ prefix: `${me.id}/` });
  for (let i = 0; i < blobs.length; i += 20) await Promise.all(blobs.slice(i, i + 20).map((b) => store.delete(b.key)));
  for (const t of ["pics", "looks", "notes", "vaults"]) await db.pool.query(`DELETE FROM ${t} WHERE user_id = $1`, [me.id]);
  // "start over" keeps the login: for someone who lost both password and recovery code
  if (new URL(req.url).searchParams.get("keep") !== "login") await admin.deleteUser(me.id);
  return reply({ ok: true });
};

export const config: Config = { path: "/api/account", method: "DELETE" };
