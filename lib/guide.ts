import OpenAI from "openai";
import { extractText, getDocumentProxy } from "unpdf";
import { MODEL } from "./answer";
import { db } from "./db";
import { quoteIsOnPage } from "./verify";

export const MAX_PAGES = 10; // per run, to keep cost and waiting time small

export type Found = { guide_page: number; guide_quote: string; text: string };

export async function readGuide(pdf: Uint8Array): Promise<{ topic: string; pages: string[] }> {
  const { text } = await extractText(await getDocumentProxy(pdf), { mergePages: false });
  return { topic: guideTopic(text[0] ?? ""), pages: text };
}

/** "CALAIM ENHANCED CARE MANAGEMENT POLICY GUIDE" gives "ENHANCED CARE MANAGEMENT". */
export function guideTopic(cover: string): string {
  const flat = cover.replace(/\s+/g, " ");
  return (flat.match(/^(.*?)\s*POLICY GUIDE/i)?.[1] ?? "").replace(/^[\d\s]*(CALAIM)?\s*/i, "").trim().slice(0, 150);
}

const RULES = `This is one page of a California Medi-Cal policy guide.
List every concrete obligation it puts on the managed care plan (MCP): things the plan must, shall, is required to or is expected to do.
One item per single action, keeping every number and deadline. A paragraph may hold several items.
Skip background, history, goals, things that are optional ("may") and duties that belong only to the state.
"text": one plain sentence starting "The MCP must", or "The MCP should" when the page says should. Never turn a should into a must.
A small number stuck after a word or phrase is a footnote mark, not part of the rule: leave it out of "text" but keep it in "quote".
"quote": the one sentence of the page it comes from, copied word for word.
If the page has none, return an empty list.`;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["text", "quote"],
        properties: { text: { type: "string" }, quote: { type: "string" } },
      },
    },
  },
};

/** Keep only rules whose sentence really is on the guide page. */
export function realOnly(items: { text: string; quote: string }[], page: string, pageNo: number): Found[] {
  return items.filter((i) => quoteIsOnPage(i.quote, page))
    .map((i) => ({ guide_page: pageNo, guide_quote: i.quote, text: i.text }));
}

export async function extractRules(ai: OpenAI, page: string, pageNo: number) {
  const res = await ai.responses.create({
    model: MODEL, instructions: RULES, input: page,
    text: { format: { type: "json_schema", name: "obligations", schema: SCHEMA, strict: true } },
  });
  const items: { text: string; quote: string }[] = JSON.parse(res.output_text).items;
  const kept = realOnly(items, page, pageNo);
  return { kept, dropped: items.length - kept.length };
}

export async function ensureTable() {
  await db.query(`create table if not exists obligations (
    id serial primary key, topic text not null, guide_page int not null, guide_quote text not null, text text not null,
    answer text, quote text, policy_no text, page_no int, reason text, review text)`);
}

// Each rule, plus the text of the policy page it quotes.
export const SELECT_RULES = `
select o.*,
  (select pg.content from pages pg join policies p on p.id = pg.policy_id
   where p.policy_no = o.policy_no and pg.page_no = o.page_no
     and position(left(regexp_replace(o.quote, '\\s+', '', 'g'), 20) in regexp_replace(pg.content, '\\s+', '', 'g')) > 0
   limit 1) as page_text
from obligations o`;
