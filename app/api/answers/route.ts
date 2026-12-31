import { ADD_TOPIC, db, SELECT_ANSWERS } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  await db.query(ADD_TOPIC);
  const { rows } = await db.query(`${SELECT_ANSWERS} order by a.question_no`);
  return Response.json({ answers: rows });
}
