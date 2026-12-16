; Prueba de cambio de filamento (no imprime nada). Calienta, hace home y lanza M600.
M140 S60
M104 S205
G28
M190 S60
M109 S205
G1 Z20 F600
M117 Prueba M600
M600 B5 X5 Y200 Z10
M117 Prueba OK
G1 X110 Y110 F3000
M104 S0
M140 S0
M84
