import { extractText, getDocumentProxy } from "unpdf";

export type Question = { no: number; text: string; topic?: string };

/** What the whole form is about, e.g. "Hospice Services". Many questions never say it themselves. */
export function parseTopic(text: string): string {
  const flat = text.replace(/\s+/g, " ");
  const title = flat.match(/Citations?:\s*APL [\d-]+:\s*(.{3,150}?)\s*Policies and Procedures/)?.[1] ?? "";
  return title.replace(/\s*(and )?Medi-Cal Managed Care/, "").trim();
}

/** Pull the numbered questions out of a DHCS Submission Review Form. */
export async function readQuestions(pdf: Uint8Array): Promise<Question[]> {
  const { text } = await extractText(await getDocumentProxy(pdf), { mergePages: true });
  const topic = parseTopic(text);
  return parseQuestions(text).map((q) => ({ ...q, topic }));
}

export function parseQuestions(text: string): Question[] {
  // Drop the page footer ("Rev. 08/2023") that lands in the middle of questions.
  const flat = text.replace(/Rev\. \d{2}\/\d{4}/g, " ").replace(/\s+/g, " ");
  const found: Question[] = [];
  let from = 0;
  for (let no = 1; ; no++) {
    const start = new RegExp(`(?<![\\d.])${no}\\. (?=[A-Z])`, "g");
    start.lastIndex = from;
    const m = start.exec(flat);
    if (!m) return found;
    from = m.index + m[0].length;
    const end = flat.indexOf("(Reference", from);
    found.push({ no, text: flat.slice(from, end < 0 ? from + 600 : end).trim() });
  }
}
