"""File one council record: python3 rules/scripts/file-record.py <council file> < record.json

The input is { oracleId: record } (as in rules/data/behaviours/*.json). The card leaves the blocked list
(disputed.json, DISPUTED.md) and the reviewed drafts (rules/data/partial/*.json); records.json is rebuilt by build-records.ts.
"""
import glob, json, sys, os
root = os.path.join(os.path.dirname(__file__), '..', 'data')
path = os.path.join(root, 'behaviours', sys.argv[1] + '.json')
new = json.load(sys.stdin)
f = json.load(open(path)) if os.path.exists(path) else {'batch': sys.argv[1], 'createdAt': '2026-12-25T12:00:00.000Z', 'by': 'engine coverage (gate 1): cards the census found not clean, each reading checked against the card and the rules', 'records': {}}
f['records'].update(new)
dump = lambda p, d: open(p, 'w').write(json.dumps(d, indent=1, ensure_ascii=False) + '\n')
dump(path, f)
p = os.path.join(root, 'behaviours', 'disputed.json')
d = json.load(open(p))
for k, v in d.items():
    if isinstance(v, list): d[k] = [x for x in v if not (isinstance(x, dict) and x.get('oracleId') in new)]
dump(p, d)
p = os.path.join(root, 'behaviours', 'DISPUTED.md')
names = [r['name'] for r in new.values()]
lines = [l for l in open(p) .read().splitlines(True) if not any(l.startswith(f'- **{n}**') for n in names)]
open(p, "w").writelines(lines)
for p in glob.glob(os.path.join(root, 'partial', '*.json')):
    d = json.load(open(p))
    if any(i in d['drafts'] for i in new):
        for i in new: d['drafts'].pop(i, None)
        dump(p, d)
