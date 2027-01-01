import { sql } from "@/lib/db";

export async function allowAi(
  userKey: string,
  userLimit: number,
  globalKey: string,
  globalLimit: number,
  windowMs: number,
) {
  const since = new Date(Date.now() - windowMs).toISOString();
  await sql("delete from rate_hits where hit_at < $1", [since]);
  const userRows = await sql<{ n: string }>(
    "select count(*)::text as n from rate_hits where key = $1 and hit_at >= $2",
    [userKey, since],
  );
  if (Number(userRows[0]?.n ?? 0) >= userLimit) return false;
  const globalRows = await sql<{ n: string }>(
    "select count(*)::text as n from rate_hits where key = $1 and hit_at >= $2",
    [globalKey, since],
  );
  if (Number(globalRows[0]?.n ?? 0) >= globalLimit) return false;
  await sql("insert into rate_hits (key) values ($1), ($2)", [userKey, globalKey]);
  return true;
}
