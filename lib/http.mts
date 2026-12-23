import { getUser } from "@netlify/identity";

export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export const fail = (status: number, code: string) => reply({ code }, status);

/** The logged-in person, or a ready-made refusal. Writes must come from our own pages. */
export async function who(req: Request): Promise<{ id: string } | Response> {
  if (req.method !== "GET" && req.headers.get("origin") !== new URL(req.url).origin) return fail(403, "origin");
  const user = await getUser();
  return user ? { id: user.id } : fail(401, "login");
}
