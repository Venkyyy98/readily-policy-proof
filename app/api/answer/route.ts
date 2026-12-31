import OpenAI from "openai";
import { findPages, judge } from "../../../lib/answer";
import { ADD_TOPIC, db, SELECT_ANSWERS } from "../../../lib/db";

export const maxDuration = 60;

// One question per request, so no request runs long.
export async function POST(req: Request) {
  const { no, text, topic: sent } = await req.json();
  if (!Number.isInteger(no) || typeof text !== "string" || !text || text.length > 3000)
    return Response.json({ error: "Bad question." }, { status: 400 });
  try {
    const ai = new OpenAI({ maxRetries: 4 });
    await db.query(ADD_TOPIC);
    const saved = (await db.query("select topic from answers where question_no = $1", [no])).rows[0]?.topic;
    const topic: string = typeof sent === "string" && sent ? sent.slice(0, 150) : saved ?? "";
    const client = await db.connect();
    let pages;
    try {
      pages = await findPages(client, ai, text, topic);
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
    // One form has one topic, so fill it in for answers saved without it.
    if (topic) await db.query("update answers set topic = $1 where topic is null or topic = ''", [topic]);
    const { rows } = await db.query(`${SELECT_ANSWERS} where a.question_no = $1`, [no]);
    return Response.json({ answer: rows[0] });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not answer this question. Try again." }, { status: 500 });
  }
}
