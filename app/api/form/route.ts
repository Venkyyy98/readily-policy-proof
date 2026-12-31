import { readQuestions } from "../../../lib/questions";

export async function POST(req: Request) {
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a PDF file." }, { status: 400 });
  try {
    const questions = await readQuestions(new Uint8Array(await file.arrayBuffer()));
    if (!questions.length) return Response.json({ error: "No numbered questions found in this PDF." }, { status: 400 });
    return Response.json({ questions });
  } catch {
    return Response.json({ error: "That file could not be read as a PDF." }, { status: 400 });
  }
}
