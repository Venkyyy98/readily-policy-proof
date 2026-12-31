"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, Highlighted, json } from "./shared";

type Question = { no: number; text: string; topic?: string };
type Result = Question & {
  answer: "Yes" | "No" | "Needs Review";
  quote: string | null; policy_no: string | null; page_no: number | null;
  reason: string; review: "approved" | "rejected" | null; page_text: string | null;
};
const FILTERS = ["All", "Needs Review", "No", "Yes"] as const;

export default function Home() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [results, setResults] = useState<Record<number, Result>>({});
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const keep = (list: Result[]) => setResults((old) => ({ ...old, ...Object.fromEntries(list.map((r) => [r.no, r])) }));

  useEffect(() => {
    // Remember the uploaded form (and its topic) across page refreshes.
    try {
      const saved = JSON.parse(localStorage.getItem("form") || "[]");
      if (saved.length) setQuestions(saved);
    } catch {}
    api("/api/answers").then(({ answers }) => {
      keep(answers);
      setQuestions((q) => (q.length ? q : answers.map((a: Result) => ({ no: a.no, text: a.text, topic: a.topic }))));
    }).catch((e) => setError(e.message));
  }, []);

  const resultFor = (q: Question) => (results[q.no]?.text === q.text ? results[q.no] : undefined);
  const waiting = questions.filter((q) => !resultFor(q));
  const answered = questions.map(resultFor).filter((r): r is Result => !!r);
  const shown = questions.filter((q) => filter === "All" || resultFor(q)?.answer === filter);

  async function upload(file: File) {
    setError(""); setBusy("Reading the form");
    try {
      const body = new FormData();
      body.set("file", file);
      const { questions: list } = await api("/api/form", { method: "POST", body });
      setQuestions(list);
      try { localStorage.setItem("form", JSON.stringify(list)); } catch {}
      setFilter("All");
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  }

  async function run(list: Question[]) {
    setError("");
    let done = 0;
    const queue = [...list];
    async function worker() {
      for (let q = queue.shift(); q; q = queue.shift()) {
        setBusy(`Checking policies: ${done} of ${list.length} done`);
        try { keep([(await api("/api/answer", json(q))).answer]); }
        catch (e) { setError(`Question ${q.no}: ${(e as Error).message}`); }
        done++;
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    setBusy("");
  }

  async function review(r: Result, value: "approved" | "rejected") {
    const next = r.review === value ? null : value;
    try { await api("/api/review", json({ no: r.no, review: next })); keep([{ ...r, review: next }]); }
    catch (e) { setError((e as Error).message); }
  }

  function download() {
    const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["No", "Question", "Answer", "Policy", "Page", "Quote", "Reason", "Review"],
      ...answered.map((r) => [r.no, r.text, r.answer, r.policy_no, r.page_no, r.quote, r.reason, r.review])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.map((row) => row.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    a.download = "review-findings.csv";
    a.click();
  }

  return (
    <main>
      <nav className="bar"><strong>Review form</strong><Link href="/guide">Policy guide check</Link></nav>
      <h1>Policy Proof Finder</h1>
      <p className="sub">Upload a DHCS review form. Each question is checked against your Medi-Cal policies. You make the final call.</p>

      <div className="bar">
        <label className="button">
          Upload review form (PDF)
          <input type="file" accept="application/pdf" hidden disabled={!!busy}
            onChange={(e) => { if (e.target.files?.[0]) upload(e.target.files[0]); e.target.value = ""; }} />
        </label>
        {waiting.length > 0 && (
          <>
            <button disabled={!!busy} onClick={() => run(waiting.slice(0, 10))}>Check next {Math.min(10, waiting.length)}</button>
            <button disabled={!!busy} onClick={() => run(waiting)}>Check all {waiting.length}</button>
          </>
        )}
        {answered.length > 0 && (
          <button disabled={!!busy} onClick={() => confirm("Check every question again? This uses API credit and clears your approvals.") && run(questions)}>
            Check all {questions.length} again
          </button>
        )}
        {answered.length > 0 && <button onClick={download}>Download CSV</button>}
      </div>
      {busy && <p role="status">{busy}…</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {questions.length > 0 && (
        <div className="bar">
          {FILTERS.map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f} ({f === "All" ? questions.length : answered.filter((r) => r.answer === f).length})
            </button>
          ))}
          <span className="sub">{answered.filter((r) => r.review).length} of {questions.length} reviewed</span>
        </div>
      )}

      {shown.map((q) => {
        const r = resultFor(q);
        return (
          <article key={q.no}>
            <header>
              <strong>Question {q.no}</strong>
              <span className={`tag ${r ? r.answer.replace(" ", "") : ""}`}>{r ? r.answer : "Not checked"}</span>
              {r?.review && <span className="sub">You {r.review} this</span>}
            </header>
            <p>{q.text}</p>
            {r && (
              <>
                <p className="sub">{r.reason}</p>
                {r.quote && <blockquote>{r.quote}<cite>{r.policy_no}, page {r.page_no}</cite></blockquote>}
                {!r.quote && r.policy_no && <p><strong>Look at {r.policy_no}, page {r.page_no}</strong></p>}
                {r.page_text && (
                  <details>
                    <summary>See the full page</summary>
                    <pre>{r.quote ? <Highlighted text={r.page_text} quote={r.quote} /> : r.page_text}</pre>
                  </details>
                )}
                <div className="bar">
                  <button className={r.review === "approved" ? "on" : ""} onClick={() => review(r, "approved")}>Approve</button>
                  <button className={r.review === "rejected" ? "on" : ""} onClick={() => review(r, "rejected")}>Reject</button>
                  <button disabled={!!busy} onClick={() => run([q])}>Check again</button>
                </div>
              </>
            )}
          </article>
        );
      })}
    </main>
  );
}
