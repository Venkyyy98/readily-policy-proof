"""Give every page an embedding (numbers that capture meaning). Safe to re-run."""
import os
from pathlib import Path
import psycopg
from openai import OpenAI

client = OpenAI(max_retries=8)

with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
    db.execute(Path(__file__).parent.parent.joinpath("db/step2.sql").read_text())
    todo = db.execute("select id, content from pages where embedding is null and btrim(content) <> '' order by id").fetchall()
    for i in range(0, len(todo), 100):
        batch = todo[i:i + 100]
        out = client.embeddings.create(model="text-embedding-3-small", input=[c[:12000] for _, c in batch])
        with db.cursor() as cur:
            cur.executemany("update pages set embedding = %s::vector where id = %s",
                            [(str(d.embedding), pid) for d, (pid, _) in zip(out.data, batch)])
        print(f"{min(i + 100, len(todo))}/{len(todo)} pages")
    print("done")
