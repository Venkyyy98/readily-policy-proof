import OpenAI from "openai";
import { findPages, judge } from "../../../../lib/answer";
import { db } from "../../../../lib/db";
import { SELECT_RULES } from "../../../../lib/guide";

export const maxDuration = 60;

// One rule per request, so no request runs long.
export async function POST(req: Request) {
  const { id } = await req.json();
  if (!Number.isInteger(id)) return Response.json({ error: "Bad request." }, { status: 400 });
  try {
    const rule = (await db.query("select text, topic from obligations where id = $1", [id])).rows[0];
    if (!rule) return Response.json({ error: "That rule is gone. Refresh the page." }, { status: 404 });
    const ai = new OpenAI({ maxRetries: 4 });
    const client = await db.connect();
    let pages;
    try {
      pages = await findPages(client, ai, rule.text, rule.topic);
    } finally {
      client.release();
    }
    console.log(`Rule ${id} (${rule.topic || "no topic"}) read: ${pages.map((p) => `${p.policy_no} p${p.page_no}`).join(", ")}`);
    const a = await judge(ai, rule.text, pages);
    await db.query(
      "update obligations set answer=$2, quote=$3, policy_no=$4, page_no=$5, reason=$6, review=null where id=$1",
      [id, a.answer, a.quote, a.policy_no, a.page_no, a.reason],
    );
    return Response.json({ rule: (await db.query(`${SELECT_RULES} where o.id = $1`, [id])).rows[0] });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not check this rule. Try again." }, { status: 500 });
  }
}
