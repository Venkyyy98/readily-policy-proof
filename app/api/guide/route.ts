import OpenAI from "openai";
import { db } from "../../../lib/db";
import { ensureTable, extractRules, MAX_PAGES, readGuide, SELECT_RULES } from "../../../lib/guide";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const all = async () => (await db.query(`${SELECT_RULES} order by o.id`)).rows;

export async function GET() {
  try {
    await ensureTable();
    return Response.json({ rules: await all() });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not load saved rules." }, { status: 500 });
  }
}

// Read the chosen guide pages and save the rules found on them.
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  const from = Number(form.get("from"));
  const to = Number(form.get("to"));
  if (!(file instanceof File)) return Response.json({ error: "Choose a PDF file." }, { status: 400 });
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to - from >= MAX_PAGES)
    return Response.json({ error: `Choose at most ${MAX_PAGES} pages.` }, { status: 400 });
  try {
    const { topic, pages } = await readGuide(new Uint8Array(await file.arrayBuffer()));
    if (from > pages.length) return Response.json({ error: `This PDF has ${pages.length} pages.` }, { status: 400 });
    const ai = new OpenAI({ maxRetries: 4 });
    const results = await Promise.all(pages.slice(from - 1, to).map((p, i) => extractRules(ai, p, from + i)));
    const found = results.flatMap((r) => r.kept);
    if (!found.length) return Response.json({ error: "No rules found on those pages." }, { status: 400 });
    await ensureTable();
    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query("delete from obligations");
      for (const f of found)
        await client.query("insert into obligations (topic, guide_page, guide_quote, text) values ($1,$2,$3,$4)",
          [topic, f.guide_page, f.guide_quote, f.text]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
    return Response.json({ rules: await all(), dropped: results.reduce((n, r) => n + r.dropped, 0) });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not read the guide. Try again." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { id, review } = await req.json();
  if (!Number.isInteger(id) || ![null, "approved", "rejected"].includes(review))
    return Response.json({ error: "Bad request." }, { status: 400 });
  await db.query("update obligations set review = $2 where id = $1", [id, review]);
  return Response.json({ ok: true });
}
