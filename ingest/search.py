"""Word search over policy pages, limited to one program."""
import os, sys
import psycopg

SQL = """
with q as (  -- match ANY word; pages with more matching words rank higher
  select replace(plainto_tsquery('english', %(question)s)::text, '&', '|')::tsquery as query
)
select p.policy_no, pg.page_no, round(ts_rank_cd(pg.search, q.query, 1)::numeric, 3)
from pages pg join policies p on p.id = pg.policy_id, q
where %(program)s = any(p.programs) and pg.search @@ q.query
order by 3 desc limit 5
"""

with psycopg.connect(os.environ["DATABASE_URL"]) as db:
    for row in db.execute(SQL, {"question": sys.argv[1], "program": "Medi-Cal"}):
        print(*row)
