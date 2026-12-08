"""Summarize offline eval results: coverage by follow-up category and unsupported claims."""
import json, glob, os, sys, collections
D = os.path.join(sys.argv[1], "results", sys.argv[2] if len(sys.argv) > 2 else "run")
R = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(D, "*.json")))]
n = len(R)
ans = collections.Counter(r["judge"]["answered"] for r in R)
print(f"items {n}  yes {ans['yes']} ({ans['yes']/n:.0%})  partial {ans['partial']} ({ans['partial']/n:.0%})  no {ans['no']} ({ans['no']/n:.0%})")
av = [r for r in R if r["judge"].get("available")]
if av:
    ay = sum(1 for r in av if r["judge"]["answered"] == "yes")
    print(f"answerable from transcript {len(av)}  yes {ay} ({ay/len(av):.0%})")
uns = [r for r in R if r["judge"]["unsupported"]]
print(f"cards with unsupported claims {len(uns)} ({len(uns)/n:.0%}), claims {sum(len(r['judge']['unsupported']) for r in uns)}")
print(f"cost ${sum(r['cost'] for r in R):.2f}")
by = collections.defaultdict(collections.Counter)
for r in R:
    for c in r["cats"]: by[c][r["judge"]["answered"]] += 1
for c, v in by.items():
    t = sum(v.values()); print(f"  {c}: n={t} yes={v['yes']} partial={v['partial']} no={v['no']}")
print("still invalid after retries", sum(1 for r in R if r.get("invalid")))
st = collections.Counter(r["card"]["status"] for r in R); print("card status", dict(st))
