import pg from "pg";

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });

// Each saved answer, plus the text of the page it quotes.
export const SELECT_ANSWERS = `
select a.question_no as no, a.question as text, a.answer, a.quote, a.policy_no, a.page_no, a.reason, a.review,
  (select pg.content from pages pg join policies p on p.id = pg.policy_id
   where p.policy_no = a.policy_no and pg.page_no = a.page_no
     and (a.quote is null or position(left(regexp_replace(a.quote, '\\s+', '', 'g'), 20) in regexp_replace(pg.content, '\\s+', '', 'g')) > 0)
   limit 1) as page_text
from answers a`;
