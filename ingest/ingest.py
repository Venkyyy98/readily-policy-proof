"""Read every policy PDF page by page, tag its programs, save to PostgreSQL."""
import os, re, sys
from pathlib import Path
import pymupdf
import psycopg

TICKED = "[☒🗹✔■]"
PROGRAMS = ["Medi-Cal", "OneCare Connect", "OneCare", "PACE", "Administrative"]

def programs_of(text):
    """Return the programs ticked in the 'Applicable to' box."""
    match = re.search(r"Applicable\s+to\s*:", text)
    if not match:
        return []
    box = text[match.start():match.start() + 600]
    return [p for p in PROGRAMS
            if re.search(TICKED + r"\s*" + p + (r"(?!\s*Connect)" if p == "OneCare" else ""), box)]

def main(folder):
    with psycopg.connect(os.environ["DATABASE_URL"]) as db:
        db.execute(Path(__file__).parent.parent.joinpath("db/schema.sql").read_text())
        for pdf in sorted(Path(folder).rglob("*.pdf")):
            with pymupdf.open(pdf) as doc:
                pages = [page.get_text(sort=True).replace("\x00", "") for page in doc]
            policy_id = db.execute(
                "insert into policies (policy_no, file_name, folder, programs) values (%s,%s,%s,%s) returning id",
                (pdf.name.split("_")[0], pdf.name, pdf.parent.name, programs_of("\n".join(pages[:3]))),
            ).fetchone()[0]
            with db.cursor() as cur:
                cur.executemany("insert into pages (policy_id, page_no, content) values (%s,%s,%s)",
                                [(policy_id, n, t) for n, t in enumerate(pages, 1)])

if __name__ == "__main__":
    main(sys.argv[1])
