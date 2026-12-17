"""Vista 2D: base azul, relieve blanco, en rojo los trazos mas finos que el minimo."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from llavero import build, ROOT

from shapely.plotting import plot_polygon
def fill(ax, g, hole=None, color="k", lw=0):
    if not g.is_empty:
        plot_polygon(g, ax=ax, add_points=False, facecolor=color, edgecolor=color, linewidth=lw)

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "render", "llavero_2d.png")
sil, top, thin, base, rel = build()
fig, ax = plt.subplots(figsize=(6, 9), dpi=160)
fill(ax, sil, color="#1f4fbf", lw=0, hole="white")
fill(ax, top, color="#f4f4f0", lw=0)
if not thin.is_empty: fill(ax, thin, color="red", lw=0)
ax.set_aspect("equal"); ax.axis("off"); fig.tight_layout(); fig.savefig(out)
