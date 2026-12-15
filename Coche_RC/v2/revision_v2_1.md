# Revision 1 de la version 2 (direccion por servo)

## 1. Mallas cerradas y cuerpo unico (piezas nuevas)
- [OK] Pieza 1 v2 - chasis y carroceria: cerrada (watertight=True, normales=True), 366640 triangulos, 340.05 cm3
- [OK] Pieza 1 v2 - chasis y carroceria: numero de cuerpos = 1
  - tamano 215.3 x 116.7 x 44.8 mm
- [OK] Pieza 4 - mangueta derecha: cerrada (watertight=True, normales=True), 1088 triangulos, 2.87 cm3
- [OK] Pieza 4 - mangueta derecha: numero de cuerpos = 1
  - tamano 14.0 x 21.7 x 15.9 mm
- [OK] Pieza 4 - mangueta izquierda: cerrada (watertight=True, normales=True), 1088 triangulos, 2.87 cm3
- [OK] Pieza 4 - mangueta izquierda: numero de cuerpos = 1
  - tamano 14.0 x 21.7 x 15.9 mm
- [OK] Pieza 5 - bieleta (x2): cerrada (watertight=True, normales=True), 696 triangulos, 0.46 cm3
- [OK] Pieza 5 - bieleta (x2): numero de cuerpos = 1
  - tamano 48.1 x 9.2 x 2.0 mm
- [OK] Altura pieza 1 v2 = 44.80 mm (max 45)
- [OK] Largo total = 215.3 mm (~215)
- [OK] Ancho total = 116.7 mm (~115)
- [OK] pieza4_mangueta_derecha.stl: misma pieza que la montada (volumen 2866.0 mm3)
- [OK] pieza4_mangueta_izquierda.stl: misma pieza que la montada (volumen 2866.0 mm3)

  Techo y ruedas: los STL de la v1 (placa 2) sin cambios.

## 2. Piezas montadas en reposo (servo a 0): interferencias
- [OK] carroceria vs techo v1: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda tras der: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda del der: volumen comun 0.0000 mm3
- [OK] carroceria vs mangueta der: volumen comun 0.0000 mm3
- [OK] carroceria vs bieleta der: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda tras izq: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda del izq: volumen comun 0.0000 mm3
- [OK] carroceria vs mangueta izq: volumen comun 0.0000 mm3
- [OK] carroceria vs bieleta izq: volumen comun 0.0000 mm3
- [OK] carroceria vs servo SG90 (caja): volumen comun 0.0000 mm3
- [OK] carroceria vs brazo del servo: volumen comun 0.0000 mm3

## 3. Holguras fijas
- [OK] Buje rueda del der a su mangueta: 0.40 mm
- [OK] Tornillo-eje M3x20 al agujero de la rueda der (gira libre): 0.40 mm
- [OK] Tornillo-eje der roscado en la guia d=2.6 de la mangueta: solape 13.5 mm3 (rosca autoterrajada)
- [OK] Pivote M3 a la mangueta der (gira libre, taladro 3.8): 0.40 mm
- [OK] Pivote M3 der roscado en la carroceria (guia d=2.6 sobre el hueco): solape 11.4 mm3
- [OK] Mangueta der a carroceria: 0.40 mm (techo del hueco a 16.9)
- [OK] Buje rueda del izq a su mangueta: 0.40 mm
- [OK] Tornillo-eje M3x20 al agujero de la rueda izq (gira libre): 0.40 mm
- [OK] Tornillo-eje izq roscado en la guia d=2.6 de la mangueta: solape 13.5 mm3 (rosca autoterrajada)
- [OK] Pivote M3 a la mangueta izq (gira libre, taladro 3.8): 0.40 mm
- [OK] Pivote M3 izq roscado en la carroceria (guia d=2.6 sobre el hueco): solape 11.4 mm3
- [OK] Mangueta izq a carroceria: 0.40 mm (techo del hueco a 16.9)
- [OK] Caja del servo a la carroceria: 0.50 mm (solo apoyan las pestanas)
- [OK] Pestana trasera del servo apoyada en su poste (z 16.9): contacto 0.32 mm3 en 0.01 mm
- [OK] Pestana delantera del servo apoyada en su poste (z 16.9): contacto 0.49 mm3 en 0.01 mm
- [OK] Servo: entra en vertical desde arriba sin tocar nada (solape maximo en el recorrido 0.000 mm3)
- [OK] Techo v1 sobre la carroceria v2: holgura lateral 0.40 mm
- [OK] Techo a la parte alta del servo: 0.70 mm

## 4. Barrido de la direccion
- [OK] bieleta der - bieleta izq: holgura minima 3.00 mm (servo -20 grados)
- [OK] bieleta der - brazo del servo: holgura minima 0.40 mm (servo -20 grados)
- [OK] bieleta der - carroceria: holgura minima 0.80 mm (servo -20 grados)
- [OK] bieleta der - mangueta der: holgura minima 0.39 mm (servo -20 grados)
- [OK] bieleta der - rueda del der: holgura minima 3.00 mm (servo -20 grados)
- [OK] bieleta izq - brazo del servo: holgura minima 0.40 mm (servo -20 grados)
- [OK] bieleta izq - carroceria: holgura minima 0.80 mm (servo -20 grados)
- [OK] bieleta izq - mangueta izq: holgura minima 0.39 mm (servo +20 grados)
- [OK] bieleta izq - rueda del izq: holgura minima 3.00 mm (servo -20 grados)
- [OK] brazo del servo - carroceria: holgura minima 1.02 mm (servo -20 grados)
- [OK] mangueta der - bieleta izq: holgura minima 3.00 mm (servo -20 grados)
- [OK] mangueta der - carroceria: holgura minima 0.40 mm (servo -20 grados)
- [OK] mangueta izq - bieleta der: holgura minima 3.00 mm (servo -20 grados)
- [OK] mangueta izq - carroceria: holgura minima 0.40 mm (servo -20 grados)
- [OK] rueda del der - carroceria: holgura minima 1.01 mm (servo +14 grados)
- [OK] rueda del izq - carroceria: holgura minima 1.01 mm (servo -14 grados)
- [OK] tornilleria brazo der - carroceria: holgura minima 2.09 mm (servo +0 grados)
- [OK] tornilleria brazo izq - carroceria: holgura minima 2.09 mm (servo +0 grados)
- [OK] tornilleria servo der - carroceria: holgura minima 2.22 mm (servo +20 grados)
- [OK] tornilleria servo izq - carroceria: holgura minima 2.22 mm (servo -20 grados)
- [OK] Rueda delantera girada hasta +-26 grados (mas que el limite): holgura a la carroceria 0.94 mm (peor a +26)
  - Servo +-20 grados -> rueda interior 22.4, exterior 19.6 grados (Ackermann)
  - Radio de giro aprox. (rueda trasera interior): 345 mm al centro del eje trasero interior
- [OK] Angulo de transmision minimo bieleta-brazo en todo el recorrido: 49 grados (>= 30)
  - Si usas el agujero del brazo del servo a 12 mm: servo +-20 -> rueda -19.4 / -16.7 grados
  - Si usas el agujero del brazo del servo a 16 mm: servo +-20 -> rueda -25.3 / -22.6 grados
  - Largo de bieleta entre centros: 40.31 mm
  - Punto mas bajo de la direccion (tornilleria): z = -3.0 -> altura libre al suelo 13.0 mm

## 5. Electronica: cajas de componentes
- [OK] motor_N20_izq (12.0 x 27.0 x 10.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] motor_N20_izq (12.0 x 27.0 x 10.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - motor_N20_izq: holgura lateral minima a la carroceria 0.60 mm
- [OK] motor_N20_der (12.0 x 27.0 x 10.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] motor_N20_der (12.0 x 27.0 x 10.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - motor_N20_der: holgura lateral minima a la carroceria 0.60 mm
- [OK] driver_TB6612FNG (22.6 x 22.6 x 10.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] driver_TB6612FNG (22.6 x 22.6 x 10.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - driver_TB6612FNG: holgura lateral minima a la carroceria 0.50 mm
- [OK] ESP32_C3_SuperMini (24.0 x 28.0 x 8.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] ESP32_C3_SuperMini (24.0 x 28.0 x 8.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - ESP32_C3_SuperMini: holgura lateral minima a la carroceria 0.50 mm
- [OK] LiPo_2S (40.0 x 74.0 x 20.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] LiPo_2S (40.0 x 74.0 x 20.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - LiPo_2S: holgura lateral minima a la carroceria 0.60 mm
- [OK] MP1584 (20.0 x 24.0 x 7.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] MP1584 (20.0 x 24.0 x 7.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - MP1584: holgura lateral minima a la carroceria 0.50 mm
- [OK] interruptor (19.0 x 13.0 x 15.0) vs carroceria: solape 0.000, con margen 0.4: 0.000 mm3
- [OK] interruptor (19.0 x 13.0 x 15.0) vs techo: solape 0.000, con margen 0.4: 0.000 mm3
  - interruptor: holgura lateral minima a la carroceria 1.00 mm
- [OK] driver_TB6612FNG a LiPo_2S: 4.90 mm
- [OK] ESP32_C3_SuperMini a LiPo_2S: 3.00 mm
- [OK] LiPo_2S a MP1584: 2.90 mm
- [OK] LiPo_2S a interruptor: 4.00 mm
- [OK] Brazo del servo (barrido +-32 grados) a MP1584: 0.64 mm
- [OK] Brazo del servo (barrido +-32 grados) a interruptor: 5.00 mm
- [OK] Brazo del servo (barrido +-32 grados) a LiPo_2S: 5.00 mm

## 6. Voladizos y puentes (orientacion de impresion)
- [OK] Pieza 1 v2 - chasis y carroceria: capa a capa lo maximo que sobresale por encima de 45 grados = 0.10 mm (area 0.16 mm2) en [73.5, 0.0, 17.22]; admisible < 0.15
  - facetas > 45.5 grados que no son puente: 61.46 mm2
- [OK] Pieza 1 v2 - chasis y carroceria: 12 techos planos/puentes, luz maxima 28.5 mm (max 34.0)
  - puente luz 28.5 mm, area 1386.0 mm2, en [79.4, -44.3, 38.0]
  - puente luz 28.5 mm, area 1385.9 mm2, en [78.8, 45.5, 38.0]
  - puente luz 23.2 mm, area 577.5 mm2, en [-70.7, -53.8, 38.0]
  - puente luz 23.2 mm, area 577.5 mm2, en [-70.6, 53.9, 38.0]
  - puente luz 23.2 mm, area 433.8 mm2, en [74.8, 21.0, 16.9]
  - puente luz 23.2 mm, area 433.8 mm2, en [74.9, -21.0, 16.9]
- [OK] Pieza 4 - mangueta derecha: capa a capa lo maximo que sobresale por encima de 45 grados = 0.00 mm (area 0.00 mm2); admisible < 0.15
  - facetas > 45.5 grados que no son puente: 0.00 mm2
  - sin techos planos
- [OK] Pieza 4 - mangueta izquierda: capa a capa lo maximo que sobresale por encima de 45 grados = 0.00 mm (area 0.00 mm2); admisible < 0.15
  - facetas > 45.5 grados que no son puente: 0.00 mm2
  - sin techos planos
- [OK] Pieza 5 - bieleta (x2): capa a capa lo maximo que sobresale por encima de 45 grados = 0.00 mm (area 0.00 mm2); admisible < 0.15
  - facetas > 45.5 grados que no son puente: 0.00 mm2
  - sin techos planos

## 7. Paredes finas (< 1.2 mm)
- [OK] Pieza 1 v2 - chasis y carroceria: 150000 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)
- [OK] Pieza 4 - mangueta derecha: 1088 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)
- [OK] Pieza 4 - mangueta izquierda: 1088 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)
- [OK] Pieza 5 - bieleta (x2): 696 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)

## 8. Placas en la cama (220 x 220 x 250)
- [OK] placa1v2_chasis_carroceria.stl: X 2.3..217.6, Y 51.7..168.3, Z 0.0..44.8
- [OK] placa1v2_chasis_carroceria.stl: 1 objeto(s) (esperados 1)
- [OK] placa3_direccion.stl: X 86.0..134.0, Y 82.0..138.0, Z 0.0..15.9
- [OK] placa3_direccion.stl: 4 objeto(s) (esperados 4)

## 9. G-code
- [OK] placa1v2_chasis_carroceria.gcode: layer_height=0.28, first_layer_height=0.28, perimeters=2, fill_density=8%, fill_pattern=gyroid, support_material=0, raft_layers=0, nozzle_diameter=0.4
- [OK] placa1v2_chasis_carroceria.gcode: 1 objeto(s) laminados (esperados 1)
- [OK] placa1v2_chasis_carroceria.gcode: extrusion X 2.0..217.4, Y 10.0..168.1, Z max 44.80
  - tiempo 10h 51m 29s, filamento 137.23 g / 46011.24 mm
- [OK] placa3_direccion.gcode: layer_height=0.28, first_layer_height=0.28, perimeters=4, fill_density=40%, fill_pattern=gyroid, support_material=0, raft_layers=0, nozzle_diameter=0.4
- [OK] placa3_direccion.gcode: 4 objeto(s) laminados (esperados 4)
- [OK] placa3_direccion.gcode: extrusion X 2.0..133.8, Y 10.0..140.0, Z max 15.96
  - tiempo 45m 48s, filamento 7.27 g / 2437.62 mm

Tiempo de revision: 19 s

**Resultado: TODO CORRECTO**

---
**Cambios después de esta revisión** (por el aviso de PrusaSlicer "Floating bridge anchors"; se revisaron los extremos de cada línea de puente del G-code):
- Techo del hueco de cada mangueta subido de 16,9 a 17,5 mm (1,0 mm de holgura sobre la mangueta) y, hacia la rueda, en rampa de 38° en vez de plano. Ya no queda ningún extremo de puente sin apoyo encima de las manguetas.
- Canal de las bieletas subido de 3,8 a 4,4 mm (1,4 mm sobre la bieleta). Junto al brazo del servo, el canal sube a la altura de su hueco (12,6 mm), sin escalón apoyado en un puente.
- Las manguetas y bieletas (placa 3) no cambian: el G-code de la placa 3 es idéntico salvo la fecha.
La revisión 2 se hizo sobre la geometría final.
