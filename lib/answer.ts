import OpenAI from "openai";
import type { Client } from "pg";
import { quoteIsOnPage } from "./verify";

export const MODEL = process.env.OPENAI_MODEL || "gpt-6-luna";

export type Page = { policy_no: string; page_no: number; content: string };
export type Answer = {
  answer: "Yes" | "No" | "Needs Review";
  quote: string | null;
  policy_no: string | null;
  page_no: number | null;
  reason: string;
};

// Word search and meaning search each rank pages; adding 1/(60+rank) merges the two lists.
export const SEARCH_SQL = `
with q as (select replace(plainto_tsquery('english', $1)::text, '&', '|')::tsquery as query),
allowed as (
  select pg.id, pg.page_no, pg.content, pg.search, pg.embedding, p.policy_no
  from pages pg join policies p on p.id = pg.policy_id
  where $3 = any(p.programs)
),
words as (
  select id, row_number() over (order by ts_rank_cd(search, q.query, 1) desc) as rank
  from allowed, q where search @@ q.query order by rank limit 30
),
meaning as (
  select id, row_number() over (order by embedding <=> $2::vector) as rank
  from allowed where embedding is not null order by rank limit 30
)
select a.policy_no, a.page_no, a.content
from (select id, sum(1.0 / (60 + rank)) as score
      from (select * from words union all select * from meaning) both_lists
      group by id) s
join allowed a on a.id = s.id
order by s.score desc, a.id limit 8`;

async function search(db: Client, ai: OpenAI, query: string, program: string): Promise<Page[]> {
  const e = await ai.embeddings.create({ model: "text-embedding-3-small", input: query });
  const { rows } = await db.query(SEARCH_SQL, [query, JSON.stringify(e.data[0].embedding), program]);
  return rows;
}

export async function findPages(db: Client, ai: OpenAI, question: string, topic = "", program = "Medi-Cal"): Promise<Page[]> {
  // Long legal questions search badly, so first shorten them. The judge still sees the full question.
  const short = await ai.responses.create({
    model: MODEL,
    instructions: "Rewrite this requirement as a search query of at most 12 words. Keep the topic, actions, numbers and deadlines. Drop background reasons. Reply with the query only.",
    input: question,
  });
  const query = short.output_text.trim() || question;
  const hits = await search(db, ai, topic ? `${topic}: ${query}` : query, program);
  // The main policy comes from the form's topic, so a question that never says "hospice" still gets it.
  return addMainPolicy(db, hits, topic ? await search(db, ai, topic, program) : hits);
}

// Eight pages can miss part of the main policy, so also give the AI the rest of it.
async function addMainPolicy(db: Client, hits: Page[], about: Page[]): Promise<Page[]> {
  const count = (no: string) => about.filter((h) => h.policy_no === no).length;
  // The policy with the most hits; on a tie, the higher ranked one.
  const main = about.reduce((best, h) => (count(h.policy_no) > count(best) ? h.policy_no : best), about[0]?.policy_no);
  if (!main) return hits;
  const { rows } = await db.query(
    `select p.policy_no, pg.page_no, pg.content from pages pg join policies p on p.id = pg.policy_id
     where p.policy_no = $1 order by pg.page_no`,
    [main],
  );
  if (rows.length > 30) return hits; // too long to send whole
  return [...hits, ...rows.filter((r: Page) => !hits.some((h) => h.policy_no === r.policy_no && h.page_no === r.page_no))];
}

const RULES = `You check whether a health plan's policies meet a state requirement.
Use only the policy pages provided. Different wording with the same meaning counts.
Judge the obligation itself. Background reasons (such as 'to avoid late referrals') and soft wording (such as 'preferably') need not be repeated in the policy. But every action the plan must take has to be stated.
Answer "Yes" only if a page states the whole requirement, including every number and deadline.
Answer "No" if the pages do not state it.
Answer "Needs Review" if it is only partly stated or pages contradict each other.
For Yes or Needs Review, copy one short, continuous quote (one sentence, no '...' and nothing joined together) exactly, word for word, from one page and give that page's number in "source".
For No, use source 0 and an empty quote. Keep the reason to one or two sentences.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "source", "quote", "reason"],
  properties: {
    answer: { type: "string", enum: ["Yes", "No", "Needs Review"] },
    source: { type: "integer" },
    quote: { type: "string" },
    reason: { type: "string" },
  },
};

export async function judge(ai: OpenAI, question: string, pages: Page[]): Promise<Answer> {
  const context = pages.map((p, i) => `### Page ${i + 1}: ${p.policy_no}, page ${p.page_no}\n${p.content}`).join("\n\n");
  const res = await ai.responses.create({
    model: MODEL,
    instructions: RULES,
    input: `Requirement: ${question}\n\n${context}`,
    text: { format: { type: "json_schema", name: "finding", schema: SCHEMA, strict: true } },
  });
  return checkList(question, check(JSON.parse(res.output_text), pages));
}

// Some questions say "the five listed elements" but the form never lists them, so a person has to compare.
export function checkList(question: string, result: Answer): Answer {
  if (!/\b(two|three|four|five|six|seven|eight|nine|ten|twelve|12|the)\s+listed\b/i.test(question)) return result;
  return { ...result, answer: "Needs Review",
           reason: `The form refers to a list it does not spell out, so compare it with the state letter. ${result.reason}` };
}

/** Code, not the AI, decides whether the proof is real. */
export function check(out: { answer: Answer["answer"]; source: number; quote: string; reason: string }, pages: Page[]): Answer {
  const page = pages[out.source - 1];
  // The AI sometimes names the wrong page, so fall back to any page it was given.
  const found = page && quoteIsOnPage(out.quote, page.content) ? page : pages.find((p) => quoteIsOnPage(out.quote, p.content));
  if (found && out.answer !== "No")
    return { answer: out.answer, quote: out.quote, policy_no: found.policy_no, page_no: found.page_no, reason: out.reason };
  if (out.answer === "No")
    return { answer: "No", quote: null, policy_no: null, page_no: null, reason: out.reason };
  return { answer: "Needs Review", quote: null, policy_no: page?.policy_no ?? null, page_no: page?.page_no ?? null,
           reason: `${out.quote ? "The quote could not be found on the cited page." : "No proof sentence was given."} ${out.reason}` };
}
