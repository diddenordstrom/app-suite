"""Draw the 2D muscle map over the body's front and back outlines: one colour per group, or orange for the group ids given."""
import sys, numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from PIL import Image, ImageDraw
A, O = sys.argv[1], sys.argv[2]  # assets folder, build folder
V = np.load(f"{O}/male.npy"); F, cur = [], None
for l in open(f"{A}/base.obj"):
    if l.startswith("g "): cur = l.split()[1]
    elif l.startswith("f ") and cur == "body":
        i = [int(t.split("/")[0]) - 1 for t in l.split()[1:]]; F += [[i[0], i[k], i[k + 1]] for k in range(1, len(i) - 1)]
F = np.array(F); PX = 100; X0, X1, Y0, Y1 = -5.4, 5.4, -8.7, 9.4; W2, H2 = int((X1 - X0) * PX), int((Y1 - Y0) * PX)
def sil(sx):
    im = Image.new("L", (W2, H2), 0); d = ImageDraw.Draw(im)
    for t in V[F]: d.polygon([((sx * x - X0) * PX, (Y1 - y) * PX) for x, y, z in t], fill=255)
    return np.asarray(im) > 0
cov = np.asarray(Image.open(f"{O}/map2d.png")) / 255; lab = np.load(f"{O}/map2d_lab.npy")
hot = set(int(x) for x in sys.argv[4].split(",")) if len(sys.argv) > 4 else None
out = []
for k, sx in enumerate([1, -1]):
    c = cov[:, k * W2:(k + 1) * W2]; l = lab[:, k * W2:(k + 1) * W2]; s = sil(sx)
    img = np.full((H2, W2, 3), 0.11)
    img[s] = 0.17
    if hot:
        col = np.where(np.isin(l, list(hot))[..., None], [1.0, 0.45, 0.12], [0.33, 0.33, 0.33])
    else:
        cm = plt.get_cmap("tab20"); col = cm((l % 20) / 20)[..., :3]
    m = s[..., None] * c[..., None]
    img = img * (1 - m) + col * m
    out.append(img[180:1600, 40:W2 - 40])
Image.fromarray((np.hstack(out) * 255).astype(np.uint8)).resize((1400, 1000)).save(sys.argv[3])
