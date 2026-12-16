"""Apply MakeHuman targets (CC0) to the hm08 base mesh: a young male with some extra muscle. Writes male.npy (all vertices)."""
import sys, numpy as np
D, T, OUT = sys.argv[1], sys.argv[2], sys.argv[3]  # base.obj folder, targets folder, output .npy
MUSCLE = float(sys.argv[4]) if len(sys.argv) > 4 else 0.6
V = np.array([[float(x) for x in l.split()[1:4]] for l in open(f"{D}/base.obj") if l.startswith("v ")])
def target(name, w):
    for l in open(f"{T}/{name}"):
        if l.startswith("#") or not l.strip(): continue
        i, dx, dy, dz = l.split(); V[int(i)] += w * np.array([float(dx), float(dy), float(dz)])
for r in ["caucasian", "african", "asian"]:
    target(f"{r}-male-young.target", 1 / 3)
target("universal-male-young-maxmuscle-averageweight.target", MUSCLE)
np.save(OUT, V)
print(V[:, 1].min(), V[:, 1].max())
