// Compares saved answers with ones checked by hand against the policy pages. Costs nothing to run.
import pg from "pg";

const EXPECTED: Record<number, [allowed: string[], why: string]> = {
  2: [["No"], "no page says hospice Members stay enrolled"],
  5: [["Yes"], "GG.1503 p.6"],
  10: [["Yes"], "GG.1503 p.2"],
  12: [["Needs Review"], "GG.1503 p.9 covers only part"],
  18: [["Needs Review"], "form does not list the five documents"],
  24: [["Yes"], "GG.1503 p.2"],
  31: [["Needs Review"], "form does not list the four items"],
  32: [["Yes", "Needs Review"], "face-to-face rules are on GG.1503 p.9-10"],
  36: [["Yes"], "GG.1503 p.2"],
  40: [["Yes"], "GG.1503 p.4-6"],
};

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const { rows } = await db.query("select question_no, answer from answers");
await db.end();
let pass = 0;
for (const [no, [allowed, why]] of Object.entries(EXPECTED)) {
  const got = rows.find((r) => r.question_no === Number(no))?.answer ?? "Not checked";
  const ok = allowed.includes(got);
  if (ok) pass++;
  console.log(`${ok ? "PASS" : "FAIL"}  Q${no}: got ${got}, expected ${allowed.join(" or ")} (${why})`);
}
console.log(`${pass} of ${Object.keys(EXPECTED).length} passed`);
