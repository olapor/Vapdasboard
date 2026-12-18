import re, sys
src, dst = sys.argv[1], sys.argv[2]
TEMP, TOTAL = 200, 138
CAMBIOS = {"1.88": ("BLANCO", "MORADO", 22), "11.48": ("MORADO", "BLANCO", 124)}
def bloque(de, a, capa, z): return f""";================================================================
; CAMBIO DE FILAMENTO {de} -> {a} | capa {capa} de {TOTAL} | Z = {z} mm
;================================================================
M117 Capa {capa}: cambia a {a}
M104 S{TEMP}
M140 S60
M400
M300 S1000 P500
M600 B5 X5 Y200 Z10 ; aparca, sube 10 mm, retrae y descarga
M104 S{TEMP}
M109 S{TEMP}
M117 Imprimiendo {a}...
"""
out, last, color, uso = [], 0.0, "BLANCO", {"BLANCO": 0.0, "MORADO": 0.0}
for line in open(src):
    m = re.match(r";CAPA_INICIO Z=([\d.]+) ", line)
    if m and m.group(1) in CAMBIOS:
        de, a, capa = CAMBIOS[m.group(1)]; out += [line, bloque(de, a, capa, m.group(1))]; color = a; continue
    if line.startswith("G92") and " E" in line: uso[color] += max(0.0, last); last = 0.0
    elif line.startswith(("G1 ", "G0 ")) and " E" in line: last = float(re.search(r"E([-\d.]+)", line).group(1))
    out.append(line)
uso[color] += max(0.0, last)
open(dst, "w").write("".join(out))
for c, mm in uso.items(): print(f"{c}: {mm/1000:.2f} m ~{mm/1000*2.98:.1f} g")
