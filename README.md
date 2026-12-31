# Policy Proof Finder

A take-home for Readily. It helps a compliance analyst at a Medi-Cal managed care plan:

1. **Review form**: upload a DHCS Submission Review Form. Each question gets Yes, No or Needs Review, with a quote and page from the plan's policies.
2. **Policy guide check**: pick up to 10 pages of a DHCS Policy Guide. The app lists the plan's obligations and marks each Covered, Partly or Missing.

A person approves or rejects every result, and can export a CSV.

## How it works

1. Policy PDFs are read page by page and tagged by program from their "Applicable to" box. Only Medi-Cal policies are searched.
2. Search combines word search and meaning search (PostgreSQL full text + pgvector, merged by rank). The main policy for the form's topic is added in full if it has 30 pages or fewer.
3. An AI model judges the requirement against those pages and returns a quote.
4. Code checks the quote is on the page, word for word. If it is not, it is never shown as proof.

Stack: Next.js, TypeScript, PostgreSQL (Neon), OpenAI, Python (PyMuPDF) for ingestion.

## Run it

Create `.env` with `OPENAI_API_KEY` and `DATABASE_URL`, and put the policy PDFs in `data/`.

```
set -a; source .env; set +a
pip install -r ingest/requirements.txt
python ingest/ingest.py "data/ENG #4/Public Policies"
python ingest/embed.py
npm install
npm run dev
```

Set `APP_PASSWORD` on a live deployment (required on Vercel).

`npm test` runs code checks. `npm run eval` compares saved answers with 10 checked by hand.

## Accuracy

9 of 10 hand-checked answers matched. The set is small and was also used while fixing bugs, so it is not a true accuracy score.

## Known limits

- Answers can differ between runs.
- It looks for sentences, so it can miss that a whole policy already satisfies a rule.
- A duty the policy gives to a provider is often marked Partly, for a person to decide.
- Questions that refer to "the five listed items" without listing them always need review.
- A rule whose sentence runs across two guide pages can be left out. The app says how many, not which.
- Tables and scanned pages are not handled specially.

## Deliberately not built

User accounts, whole-guide background processing, and editing policies.

## Next

Run a whole guide in the background and show only what changed since last year's version, build a larger evaluation set reviewed by a compliance expert, and draft suggested policy wording for gaps.
