"""Summarize synthetic runs without sending anything to a model."""
from pathlib import Path
from statistics import median
import json,sys
from fixtures import CASES

paths=[Path(p) for p in sys.argv[1:]] or sorted(Path(__file__).parent.glob('*.json'))
for path in paths:
    rows=json.loads(path.read_text(encoding='utf8'))
    if len(rows)!=len(CASES) or {r['case'] for r in rows}!=set(CASES):raise ValueError('Incomplete run: '+str(path))
    print(path.name,dict(passed=sum(x['ok'] for x in rows),total=len(rows),seconds=round(sum(x['sec'] for x in rows),3),
              median_seconds=median(x['sec'] for x in rows),median_first_tokens=median(x['first'] for x in rows),
              calls=sum(len(x['calls']) for x in rows),errors=sum(x['errors'] for x in rows),failed=[x['case'] for x in rows if not x['ok']]))
