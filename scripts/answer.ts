// Usage: npm run answer -- 10     (first 10 questions; "all" for every one)
import { readFileSync } from "node:fs";
import OpenAI from "openai";
import pg from "pg";
import { findPages, judge, MODEL } from "../lib/answer";
import { readQuestions } from "../lib/questions";

const arg = process.argv[2] ?? "10";
const form = "data/ENG #4/Regulatory Questionnaire.pdf";
const all = await readQuestions(new Uint8Array(readFileSync(form)));
const todo = arg === "all" ? all : all.slice(0, Number(arg));
console.log(`${all.length} questions found. Answering ${todo.length} with ${MODEL}.`);

const ai = new OpenAI({ maxRetries: 8 });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
for (const q of todo) {
  const a = await judge(ai, q.text, await findPages(db, ai, q.text, q.topic));
  await db.query(
    `insert into answers (question_no, question, answer, quote, policy_no, page_no, reason)
     values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (question_no) do update set question=$2, answer=$3, quote=$4, policy_no=$5,
       page_no=$6, reason=$7, review=null, created_at=now()`,
    [q.no, q.text, a.answer, a.quote, a.policy_no, a.page_no, a.reason],
  );
  console.log(`${q.no}. ${a.answer}${a.policy_no ? `  (${a.policy_no} p.${a.page_no})` : ""}`);
}
await db.end();
