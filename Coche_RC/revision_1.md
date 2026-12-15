# Revision 1 del coche RC

## Problemas encontrados en la revision 1 y como se corrigieron

| # | Problema detectado | Correccion |
|---|---|---|
| 1 | Carroceria con ~2570 mm2 de superficie con voladizo > 45 grados: el campo de las aletas (superelipsoide) no era una distancia real y el chaflan conico salia demasiado inclinado | El campo se normaliza con su gradiente horizontal antes de la correccion conica (capas a <= 37 grados) |
| 2 | Pared de 1.05 mm entre el agujero de pasador y el costado inclinado del techo | Pasadores movidos de y=46 a y=45, pasador 4.5 mm y agujero 5.5 mm de fondo |
| 3 | Aristas en cuna (< 1.2 mm) en esquinas de faros, rejilla del capo y zaga | Faros mas estrechos, rebajes de profundidad constante que siguen la superficie y suavizado gaussiano leve del campo antes de marching cubes |
| 4 | Laminas finas a ras de cama entre faldon conico y paso de rueda | Se repite el achaflanado inferior despues de la correccion conica |
| 5 | Ancho 118.6 mm (objetivo ~115) | Ruedas de 22 a 20 mm y aletas mas recogidas: 116.7 mm |
| 6 | Solo se laminaba 1 de los 5 objetos de la placa 2 | Laminado con --merge --dont-arrange: 5 objetos |
| 7 | G-code de la placa 1 hasta Z = 45.08 (45 no es multiplo de 0.28) | Altura de la pieza 1 = 44.8 mm (160 capas exactas) |
| 8 | Fallos del propio verificador: umbral de voladizo con coseno en vez de seno; holgura del techo medida contra los pasadores; puentes previstos contados como voladizo | Corregidos en verificar.py |

Nota: la comprobacion de voladizos que decide es la de capa a capa (cortes reales cada 0.28 mm).
Las facetas sueltas de la malla con mas de 45 grados (unos 5 mm2 en total, ruido de marching cubes)
se informan aparte.

## Resultado de la revision 1 tras las correcciones (antes del ajuste final de altura)


## 1. Mallas cerradas y cuerpo unico
- [OK] Pieza 1 - chasis y carroceria: cerrada (watertight=True, normales coherentes=True), 326546 triangulos, volumen 400.9 cm3
- [OK] Pieza 1 - chasis y carroceria: numero de cuerpos = 1
  - tamano 215.2 x 116.7 x 45.0 mm
- [OK] Pieza 2 - techo: cerrada (watertight=True, normales coherentes=True), 112648 triangulos, volumen 134.1 cm3
- [OK] Pieza 2 - techo: numero de cuerpos = 1
  - tamano 128.0 x 99.2 x 22.0 mm
- [OK] Pieza 3 - rueda trasera (x2): cerrada (watertight=True, normales coherentes=True), 3448 triangulos, volumen 26.7 cm3
- [OK] Pieza 3 - rueda trasera (x2): numero de cuerpos = 1
  - tamano 51.8 x 51.8 x 22.5 mm
- [OK] Pieza 3 - rueda delantera (x2): cerrada (watertight=True, normales coherentes=True), 3684 triangulos, volumen 26.3 cm3
- [OK] Pieza 3 - rueda delantera (x2): numero de cuerpos = 1
  - tamano 51.8 x 51.8 x 22.5 mm
- [OK] Altura pieza 1 = 45.00 mm (max 45.0)
- [OK] Largo total = 215.2 mm (objetivo ~215)
- [OK] Ancho total = 116.7 mm (objetivo ~115)

## 2. Piezas montadas: interferencias
- [OK] carroceria vs techo: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda tras der: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda tras izq: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda del der: volumen comun 0.0000 mm3
- [OK] carroceria vs rueda del izq: volumen comun 0.0000 mm3

## 3. Holguras
- [OK] rueda tras der (volumen de giro) a carroceria: 0.80 mm (min 0.4)
- [OK] rueda tras der (volumen de giro) a techo: 3.00 mm
- [OK] rueda tras izq (volumen de giro) a carroceria: 0.80 mm (min 0.4)
- [OK] rueda tras izq (volumen de giro) a techo: 3.00 mm
- [OK] rueda del der (volumen de giro) a carroceria: 0.80 mm (min 0.4)
- [OK] rueda del der (volumen de giro) a techo: 3.00 mm
- [OK] rueda del izq (volumen de giro) a carroceria: 0.80 mm (min 0.4)
- [OK] rueda del izq (volumen de giro) a techo: 3.00 mm
- [OK] Eje motor der (d=3) al agujero de la pared: 0.80 mm
- [OK] Tornillo M3 a buje de rueda del der (giro libre): 0.40 mm
  - M3 roscado en la carroceria: 13.1 mm3 de solape con el agujero guia d=2.6 (rosca autoterrajada, esperado >0)
- [OK] Eje motor izq (d=3) al agujero de la pared: 0.80 mm
- [OK] Tornillo M3 a buje de rueda del izq (giro libre): 0.40 mm
  - M3 roscado en la carroceria: 13.1 mm3 de solape con el agujero guia d=2.6 (rosca autoterrajada, esperado >0)
  - Techo levantado 0.5 mm: separacion lateral minima a la carroceria 0.40 mm (encaje con holgura 0.4)
- [OK] Holgura lateral del techo >= 0.4 (medido 0.40)
  - Pasadores d=2.6 en agujeros d=3.0: holgura radial 0.2 mm

## 4. Electronica: cajas de componentes
- [OK] motor_N20_izq (12.0 x 27.0 x 10.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] motor_N20_izq (12.0 x 27.0 x 10.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - motor_N20_izq: holgura lateral minima a la carroceria 0.60 mm (por debajo apoya en el suelo/cuna)
- [OK] motor_N20_der (12.0 x 27.0 x 10.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] motor_N20_der (12.0 x 27.0 x 10.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - motor_N20_der: holgura lateral minima a la carroceria 0.60 mm (por debajo apoya en el suelo/cuna)
- [OK] driver_TB6612FNG (22.6 x 22.6 x 10.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] driver_TB6612FNG (22.6 x 22.6 x 10.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - driver_TB6612FNG: holgura lateral minima a la carroceria 0.50 mm (por debajo apoya en el suelo/cuna)
- [OK] ESP32_C3_SuperMini (24.0 x 28.0 x 8.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] ESP32_C3_SuperMini (24.0 x 28.0 x 8.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - ESP32_C3_SuperMini: holgura lateral minima a la carroceria 0.50 mm (por debajo apoya en el suelo/cuna)
- [OK] LiPo_2S (40.0 x 74.0 x 20.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] LiPo_2S (40.0 x 74.0 x 20.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - LiPo_2S: holgura lateral minima a la carroceria 0.60 mm (por debajo apoya en el suelo/cuna)
- [OK] MP1584 (20.0 x 24.0 x 7.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] MP1584 (20.0 x 24.0 x 7.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - MP1584: holgura lateral minima a la carroceria 0.50 mm (por debajo apoya en el suelo/cuna)
- [OK] interruptor (13.0 x 19.0 x 15.0) vs carroceria: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
- [OK] interruptor (13.0 x 19.0 x 15.0) vs techo: solape 0.000 mm3, con margen 0.4 mm: 0.000 mm3
  - interruptor: holgura lateral minima a la carroceria 1.00 mm (por debajo apoya en el suelo/cuna)
- [OK] driver_TB6612FNG a LiPo_2S: 4.90 mm
- [OK] ESP32_C3_SuperMini a LiPo_2S: 3.00 mm
- [OK] LiPo_2S a MP1584: 4.00 mm
  - Bolsillo motor: 13.4 mm de ancho para N20 de 12 mm

## 5. Voladizos y puentes (orientacion de impresion)
- [OK] Pieza 1 - chasis y carroceria: capa a capa (0.28 mm), lo maximo que una capa sobresale por encima de 45 grados = 0.05 mm (area 0.00 mm2) en [-106.2, -0.0, 11.34]; admisible < 0.15 mm (un tercio del ancho de extrusion)
  - facetas de la malla con inclinacion > 45.5 grados (no son puentes): 0.84 mm2, la mas inclinada 58.3 grados (ruido de facetado)
- [OK] Pieza 1 - chasis y carroceria: 4 techos planos/puentes, luz maxima 23.2 mm (max 34.0)
  - puente luz 23.2 mm, area 577.5 mm2, en [-70.7, -53.8, 38.0]
  - puente luz 23.2 mm, area 577.5 mm2, en [-70.6, 53.9, 38.0]
  - puente luz 23.2 mm, area 571.3 mm2, en [68.1, -56.2, 38.0]
  - puente luz 23.2 mm, area 571.3 mm2, en [68.0, 56.2, 38.0]
- [OK] Pieza 2 - techo: capa a capa (0.28 mm), lo maximo que una capa sobresale por encima de 45 grados = 0.00 mm (area 0.00 mm2); admisible < 0.15 mm (un tercio del ancho de extrusion)
  - facetas de la malla con inclinacion > 45.5 grados (no son puentes): 0.00 mm2
- [OK] Pieza 2 - techo: 4 techos planos/puentes, luz maxima 3.0 mm (max 34.0)
  - puente luz 3.0 mm, area 7.0 mm2, en [-34.0, 45.0, 5.5]
  - puente luz 3.0 mm, area 7.0 mm2, en [-34.0, -45.0, 5.5]
  - puente luz 3.0 mm, area 7.0 mm2, en [28.0, 45.0, 5.5]
  - puente luz 3.0 mm, area 7.0 mm2, en [28.0, -45.0, 5.5]
- [OK] Pieza 3 - rueda trasera (x2): capa a capa (0.28 mm), lo maximo que una capa sobresale por encima de 45 grados = 0.00 mm (area 0.00 mm2); admisible < 0.15 mm (un tercio del ancho de extrusion)
  - facetas de la malla con inclinacion > 45.5 grados (no son puentes): 0.00 mm2
  - Pieza 3 - rueda trasera (x2): sin techos planos
- [OK] Pieza 3 - rueda delantera (x2): capa a capa (0.28 mm), lo maximo que una capa sobresale por encima de 45 grados = 0.00 mm (area 0.00 mm2); admisible < 0.15 mm (un tercio del ancho de extrusion)
  - facetas de la malla con inclinacion > 45.5 grados (no son puentes): 0.00 mm2
- [OK] Pieza 3 - rueda delantera (x2): 1 techos planos/puentes, luz maxima 6.5 mm (max 34.0)
  - puente luz 6.5 mm, area 21.8 mm2, en [0.0, 0.0, 12.0]

## 6. Paredes finas (< 1.2 mm)
- [OK] Pieza 1 - chasis y carroceria: 150000 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)
- [OK] Pieza 2 - techo: 112648 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)
- [OK] Pieza 3 - rueda trasera (x2): 3448 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)
- [OK] Pieza 3 - rueda delantera (x2): 3684 muestras, 0 puntos con pared < 1.2 mm (area 0.00 mm2)

## 7. Placas en la cama (220 x 220 x 250)
- [OK] placa1_chasis_carroceria.stl: X 2.4..217.6, Y 51.7..168.3, Z 0.0..45.0
  - 1 objeto(s) en la placa
- [OK] placa2_techo_y_4_ruedas.stl: X 16.0..204.0, Y 30.4..189.6, Z 0.0..22.5
  - 5 objeto(s) en la placa

## 8. G-code
- [OK] placa1_chasis_carroceria.gcode: ajustes layer_height=0.28, first_layer_height=0.28, perimeters=2, fill_density=8%, fill_pattern=gyroid, support_material=0, raft_layers=0, nozzle_diameter=0.4
- [OK] placa1_chasis_carroceria.gcode: 1 objeto(s) laminados (esperados 1)
- [OK] placa1_chasis_carroceria.gcode: extrusion en X 2.0..217.4, Y 10.0..168.1, Z max 45.08 (cama 220x220x250)
  - tiempo estimado 11h 3m 1s, filamento 143.55 g / 48128.64 mm
- [OK] placa2_techo_y_4_ruedas.gcode: ajustes layer_height=0.28, first_layer_height=0.28, perimeters=2, fill_density=8%, fill_pattern=gyroid, support_material=0, raft_layers=0, nozzle_diameter=0.4
- [OK] placa2_techo_y_4_ruedas.gcode: 5 objeto(s) laminados (esperados 5)
- [OK] placa2_techo_y_4_ruedas.gcode: extrusion en X 2.0..203.7, Y 10.0..189.3, Z max 22.40 (cama 220x220x250)
  - tiempo estimado 8h 17m 49s, filamento 96.43 g / 32331.91 mm

Tiempo de revision: 9 s

**Resultado: TODO CORRECTO**
