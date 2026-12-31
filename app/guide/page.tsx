"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, Highlighted, json } from "../shared";

type Rule = {
  id: number; guide_page: number; guide_quote: string; text: string;
  answer: "Yes" | "No" | "Needs Review" | null;
  quote: string | null; policy_no: string | null; page_no: number | null;
  reason: string | null; review: "approved" | "rejected" | null; page_text: string | null;
};
const LABEL = { Yes: "Covered", "Needs Review": "Partly or unsure", No: "Missing" };
const FILTERS = ["All", "No", "Needs Review", "Yes"] as const;

export default function Guide() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState(55);
  const [to, setTo] = useState(56);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const keep = (r: Rule) => setRules((old) => old.map((o) => (o.id === r.id ? r : o)));
  useEffect(() => { api("/api/guide").then((d) => setRules(d.rules)).catch((e) => setError(e.message)); }, []);

  const waiting = rules.filter((r) => !r.answer);
  const shown = rules.filter((r) => filter === "All" || r.answer === filter);

  async function find() {
    if (!file || (rules.length && !confirm("This replaces the rules below and your approvals. Continue?"))) return;
    setError(""); setNote(""); setBusy("Reading the guide");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("from", String(from));
      body.set("to", String(to));
      const d = await api("/api/guide", { method: "POST", body });
      setRules(d.rules);
      setFilter("All");
      if (d.dropped) setNote(`${d.dropped} possible rule(s) left out because their sentence could not be matched. Read those pages yourself.`);
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  }

  async function run(list: Rule[]) {
    setError("");
    let done = 0;
    const queue = [...list];
    async function worker() {
      for (let r = queue.shift(); r; r = queue.shift()) {
        setBusy(`Checking policies: ${done} of ${list.length} done`);
        try { keep((await api("/api/guide/check", json({ id: r.id }))).rule); }
        catch (e) { setError((e as Error).message); }
        done++;
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    setBusy("");
  }

  async function review(r: Rule, value: "approved" | "rejected") {
    const next = r.review === value ? null : value;
    try {
      await api("/api/guide", { ...json({ id: r.id, review: next }), method: "PATCH" });
      keep({ ...r, review: next });
    } catch (e) { setError((e as Error).message); }
  }

  function download() {
    const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["Guide page", "Rule", "Guide sentence", "Result", "Policy", "Page", "Policy quote", "Reason", "Review"],
      ...rules.map((r) => [r.guide_page, r.text, r.guide_quote, r.answer ? LABEL[r.answer] : "Not checked", r.policy_no, r.page_no, r.quote, r.reason, r.review])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.map((row) => row.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    a.download = "guide-gaps.csv";
    a.click();
  }

  return (
    <main>
      <nav className="bar"><Link href="/">Review form</Link><strong>Policy guide check</strong></nav>
      <h1>Policy Guide Check</h1>
      <p className="sub">Pick a few pages of a DHCS Policy Guide. The app lists the rules on them and checks each against your Medi-Cal policies.</p>

      <div className="bar">
        <input type="file" accept="application/pdf" disabled={!!busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <label>PDF pages <input type="number" min={1} value={from} onChange={(e) => setFrom(Number(e.target.value))} style={{ width: 64 }} /></label>
        <label>to <input type="number" min={1} value={to} onChange={(e) => setTo(Number(e.target.value))} style={{ width: 64 }} /></label>
        <button disabled={!!busy || !file} onClick={find}>Find rules</button>
      </div>
      <div className="bar">
        {waiting.length > 0 && <button disabled={!!busy} onClick={() => run(waiting)}>Check {waiting.length} rules</button>}
        {rules.length > 0 && <button onClick={download}>Download CSV</button>}
      </div>
      {busy && <p role="status">{busy}…</p>}
      {note && <p>{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {rules.length > 0 && (
        <div className="bar">
          {FILTERS.map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f === "All" ? "All" : LABEL[f]} ({f === "All" ? rules.length : rules.filter((r) => r.answer === f).length})
            </button>
          ))}
        </div>
      )}

      {shown.map((r) => (
        <article key={r.id}>
          <header>
            <strong>Guide page {r.guide_page}</strong>
            <span className={`tag ${r.answer ? r.answer.replace(" ", "") : ""}`}>{r.answer ? LABEL[r.answer] : "Not checked"}</span>
            {r.review && <span className="sub">You {r.review} this</span>}
          </header>
          <p>{r.text}</p>
          <details><summary>Where the guide says it</summary><blockquote>{r.guide_quote}</blockquote></details>
          {r.answer && (
            <>
              <p className="sub">{r.reason}</p>
              {r.quote && <blockquote>{r.quote}<cite>{r.policy_no}, page {r.page_no}</cite></blockquote>}
              {!r.quote && r.policy_no && <p><strong>Look at {r.policy_no}, page {r.page_no}</strong></p>}
              {r.page_text && (
                <details>
                  <summary>See the full policy page</summary>
                  <pre>{r.quote ? <Highlighted text={r.page_text} quote={r.quote} /> : r.page_text}</pre>
                </details>
              )}
              <div className="bar">
                <button className={r.review === "approved" ? "on" : ""} onClick={() => review(r, "approved")}>Approve</button>
                <button className={r.review === "rejected" ? "on" : ""} onClick={() => review(r, "rejected")}>Reject</button>
                <button disabled={!!busy} onClick={() => run([r])}>Check again</button>
              </div>
            </>
          )}
        </article>
      ))}
    </main>
  );
}
