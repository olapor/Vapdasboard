# Plantilla fina (1,2 mm) con el contorno y los 5 agujeros, para comprobar el encaje en la moto
import runpy, sys
sys.argv = ["modelo_tapa.py", "X", "/tmp/claude-0/s/179349846826/scratchpad/tmp.stl"]
g = runpy.run_path("modelo_tapa.py")
from shapely.geometry import Point
c, ag = g["contorno"], g["agujeros"]
ventana = c.buffer(-12)
p = g["prisma"](c.difference(ag).difference(ventana), 0, 1.2)
for x, y in g["hoyos"]:
    p += g["prisma"](Point(x, y).buffer(7, 64).difference(Point(x, y).buffer(g["R_AGUJERO"], 64)), 0, 1.2)
import trimesh
m = p.to_mesh(); trimesh.Trimesh(m.vert_properties[:, :3], m.tri_verts).export("plantilla_agujeros.stl")
