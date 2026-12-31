import { db, SELECT_ANSWERS } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const { rows } = await db.query(`${SELECT_ANSWERS} order by a.question_no`);
  return Response.json({ answers: rows });
}
