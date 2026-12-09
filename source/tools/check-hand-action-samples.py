"""Screen real posed browser skin meshes for distal triangle contact and hinge direction."""
from itertools import combinations
import json
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path
import sys

def screen(data):
    checks = data["checks"]
    groups = data["groups"]
    names = set(g["name"] for g in groups if len(g["faces"]) >= 10)
    supported = names == {d+s for d in ("Thumb","Index","Middle","Ring","Pinky") for s in "LR"}
    reach = {s:(Vector(data["base"]["Hand"+s])-Vector(data["base"]["Middle3"+s])).length for s in "LR"}
    def overlaps(state):
        trees = {}
        for g,p in zip(groups,state["pts"]):
            key=g["name"]
            tree=BVHTree.FromPolygons(p,g["faces"],all_triangles=True,epsilon=0)
            trees.setdefault(key,[]).append(tree)
        return {
            a+":"+b:hits
            for a,b in combinations(sorted(names),2) if a[-1]==b[-1]
            if (hits:=sum(len(first.overlap(second)) for first in trees[a] for second in trees[b]))
        }
    baseline = overlaps(checks["rest"])
    out = {}
    for name,state in checks.items():
        if name=="rest":continue
        action,t=name.split(":");t=float(t)
        row=out.setdefault(action,{"checks":0,"increased_contact":{},"direction_errors":{},"min_flex_palm_fraction":1.0})
        row["checks"]+=1
        cur=overlaps(state)
        increased={k:n for k,n in cur.items() if n > baseline.get(k,0)}
        if increased: row["increased_contact"][name]=increased
        if action=="roll":continue
        for bone,p in state["tip"].items():
            d=bone[:-2]; s=bone[-1]
            delta=Vector(p)-Vector(checks["rest"]["tip"][bone])
            active=action=="grip" or action=="point" and d!="Index" or (
                action=="isolate" and d==("Thumb","Index","Middle","Ring","Pinky")[int(t)])
            normalized=delta.dot(Vector(data["palms"][s]))/reach[s]
            if d=="Thumb" and s in data.get("thumbTargets",{}):
                target=Vector(data["thumbTargets"][s])
                normalized=((Vector(checks["rest"]["tip"][bone])-target).length-(Vector(p)-target).length)/reach[s]

            if active:
                row["min_flex_palm_fraction"]=min(normalized,row["min_flex_palm_fraction"])
                if normalized < .008:
                    row["direction_errors"][name+":"+bone]=round(normalized,5)
            elif delta.length/reach[s]>.005:
                row["direction_errors"][name+":"+bone]=round(delta.length/reach[s],5)
    for v in out.values():
        v["min_flex_palm_fraction"]=round(v["min_flex_palm_fraction"],5)
    verified=[k for k,v in out.items() if supported and not baseline and not (v["direction_errors"] or v["increased_contact"])]
    return dict(role=data["key"],distal_coverage=supported,baseline_contact=baseline,verified=verified,actions=out)

for p in map(Path,sys.argv[sys.argv.index("--")+1:]):
    report=screen(json.loads(p.read_text()))
    p.with_suffix(".report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report),flush=True)
