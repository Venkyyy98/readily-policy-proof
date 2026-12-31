import { db } from "../../../lib/db";

export async function POST(req: Request) {
  const { no, review } = await req.json();
  if (!Number.isInteger(no) || ![null, "approved", "rejected"].includes(review))
    return Response.json({ error: "Bad request." }, { status: 400 });
  await db.query("update answers set review = $2 where question_no = $1", [no, review]);
  return Response.json({ ok: true });
}
