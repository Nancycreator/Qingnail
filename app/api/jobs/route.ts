import { syncCalendar } from "../google/sync";
import { env } from "cloudflare:workers";
import { sql, type Row } from "../store";
import { dispatch, mailReady } from "../notifications";
import { expireHolds } from "../approval";
export async function POST(req: Request) {
  const key = (env as unknown as Record<string, string>).QING_JOB_SECRET;
  if (
    !key ||
    key.length < 32 ||
    req.headers.get("authorization") !== "Bearer " + key
  )
    return new Response(null, { status: 401 });
  const calendars = await syncCalendar();
  if (!mailReady()) return Response.json({ calendars });
  await expireHolds();
  const pending = await sql(
    "SELECT * FROM bookings WHERE mode='stripe' AND mail IS NOT NULL ORDER BY random() LIMIT 12",
  ).all<Row>();
  for (const row of pending.results) await dispatch(row);
  return Response.json({ calendars, attempted: pending.results.length });
}
