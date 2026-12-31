import OpenAI from "openai";
import { findPages, judge } from "../../../lib/answer";
import { db, SELECT_ANSWERS } from "../../../lib/db";

export const maxDuration = 60;

// One question per request, so no request runs long.
export async function POST(req: Request) {
  const { no, text, topic } = await req.json();
  if (!Number.isInteger(no) || typeof text !== "string" || !text || text.length > 3000)
    return Response.json({ error: "Bad question." }, { status: 400 });
  try {
    const ai = new OpenAI({ maxRetries: 4 });
    const client = await db.connect();
    let pages;
    try {
      pages = await findPages(client, ai, text, typeof topic === "string" ? topic.slice(0, 150) : "");
    } finally {
      client.release();
    }
    console.log(`Q${no} (${topic || "no topic"}) read: ${pages.map((p) => `${p.policy_no} p${p.page_no}`).join(", ")}`);
    const a = await judge(ai, text, pages);
    await db.query(
      `insert into answers (question_no, question, answer, quote, policy_no, page_no, reason)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (question_no) do update set question=$2, answer=$3, quote=$4, policy_no=$5,
         page_no=$6, reason=$7, review=null, created_at=now()`,
      [no, text, a.answer, a.quote, a.policy_no, a.page_no, a.reason],
    );
    const { rows } = await db.query(`${SELECT_ANSWERS} where a.question_no = $1`, [no]);
    return Response.json({ answer: rows[0] });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not answer this question. Try again." }, { status: 500 });
  }
}
