import re, sys
src, dst = sys.argv[1], sys.argv[2]
Z_CAMBIO, CAPA, TOTAL = "3.68", 30, 41
BLOQUE = f""";================================================================
; CAMBIO DE FILAMENTO MORADO -> BLANCO | capa {CAPA} de {TOTAL} | Z = {Z_CAMBIO} mm
;================================================================
M117 Capa {CAPA}: cambia a BLANCO
M104 S205          ; boquilla caliente (PLA)
M140 S60           ; cama caliente
M400               ; termina movimientos pendientes
M300 S1000 P500    ; pitido
M600 B5 X5 Y200 Z10 ; aparca en X5 Y200, sube 10 mm, retrae y descarga
M104 S205          ; por si el firmware la bajo durante la espera
M109 S205          ; espera a 205 C antes de seguir
M117 Imprimiendo BLANCO...
"""
out, last, color, uso = [], 0.0, "MORADO", {"MORADO": 0.0, "BLANCO": 0.0}
for line in open(src):
    if line.startswith(f";CAPA_INICIO Z={Z_CAMBIO} "):
        out += [line, BLOQUE]; color = "BLANCO"; continue
    if line.startswith("G92") and " E" in line:      # fin de tramo: suma el avance neto
        uso[color] += max(0.0, last); last = 0.0
    elif line.startswith(("G1 ", "G0 ")) and " E" in line:
        last = float(re.search(r"E([-\d.]+)", line).group(1))
    out.append(line)
uso[color] += max(0.0, last)
open(dst, "w").write("".join(out))
for c, mm in uso.items(): print(f"{c}: {mm/1000:.2f} m  ~{mm/1000*2.98:.1f} g")
