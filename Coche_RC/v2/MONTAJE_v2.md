# Coche RC v2 (dirección por servo): montaje

La v2 cambia la pieza 1 (chasis + carrocería) y añade la placa 3 (manguetas y bieletas). El techo y las 4 ruedas son los mismos de la v1 (placa 2).

## Qué imprimir

| Archivo para la SD | Contiene | Tiempo* | Filamento* |
|---|---|---|---|
| `v2/gcode/placa1v2_chasis_carroceria.gcode` | Pieza 1 v2: chasis + carrocería con dirección | 10 h 51 min | 137 g |
| `gcode/placa2_techo_y_4_ruedas.gcode` (v1) | Techo + 4 ruedas | 8 h 18 min | 96 g |
| `v2/gcode/placa3_direccion.gcode` | 2 manguetas + 2 bieletas (4 perímetros, relleno al 40 %) | 46 min | 7 g |

*Estimación de PrusaSlicer 2.7.2. Total: unas 19 h 55 min y 240 g; con 500 g de PLA sobra.

PrusaSlicer puede avisar de "Floating bridge anchors": quedan dos puntos pequeños en el techo del canal de las bieletas (z 4,8 y z 12,9), con 1,4 mm o más de holgura. Se imprimen bien y no afectan al montaje.

## Lista de la compra
- **1 servo SG90** (o MG90S, con engranajes metálicos y más fuerte; mismas medidas), con su bocina doble y sus 2 tornillos.
- **4 tornillos M3 × 20**: 2 de pivote de mangueta y 2 de eje de rueda delantera.
- **2 tornillos M3 × 8 de cabeza redonda (botón) + 2 arandelas M3**: unen bieleta y mangueta.
- **2 tornillos M2 × 10 + 2 tuercas M2 autoblocantes (nyloc)**: unen bieleta y bocina.
- Lo demás, como en la v1: motores N20, TB6612FNG, ESP32‑C3, MP1584, interruptor, LiPo 2S y bridas.
- Herramientas: broca o lima de 2 mm y, mejor, una gota de grasa o vaselina para los pivotes.

## Pasos
1. **Imprime** las tres placas sin girar nada. La placa 1 v2 ocupa casi todo el largo de la cama: nivela bien.
2. **Motores, batería, interruptor y placas**: igual que en la v1 (pasos 2, 3 y 5–8 de `MONTAJE.md`). El MP1584 y el interruptor van en la parte delantera de la cavidad, cada uno en su marco o hueco.
3. **Bocina**: elige el brazo doble (recto). Agranda con la broca de 2 mm el agujero **a 14 mm del eje** en cada extremo.
4. **Servo**: antes de montarlo, ponlo en el centro (90°) desde el ESP32 y coloca la bocina perpendicular al coche, a lo ancho. Mete el servo **boca abajo, en vertical, por la abertura delantera del capó**: el eje queda abajo y las orejas apoyan en los dos postes. Atorníllalo con sus tornillos en los agujeros guía de 1,6 mm.
5. **Manguetas**: son simétricas y cada una solo encaja bien en un lado. Colócala con el saliente del eje de rueda hacia fuera y el brazo apuntando **hacia dentro y hacia atrás**, hacia el servo. Si el brazo apunta hacia delante, es la del otro lado. Mete un M3 × 20 por el agujero inferior del suelo, pásalo por la mangueta (Ø 3,8, gira libre) y róscalo en el agujero guía de arriba. Apriétalo hasta que la mangueta gire suave sin holgura vertical.
6. **Bieletas** (dibujos `render/montaje_direccion_1..5.png`):
   - Primero, **en la mesa**, une las dos bieletas a la bocina. La bocina va arriba, con el buje hacia el servo, y las bieletas debajo, con su agujero pequeño (Ø 2,8) bajo cada punta. Pon un M2 × 10 desde arriba y la tuerca nyloc debajo, apretada hasta quitar el juego sin frenar.
   - Después, con el servo centrado, encaja el conjunto en el eje del servo con la bocina a lo ancho del coche, y pon el tornillo central.
   - Por último, mete el agujero grande (Ø 6) de cada bieleta en el pivote del brazo de su mangueta y sujétalo con un M3 × 8 de cabeza redonda y una arandela. El tornillo se rosca en el agujero guía del pivote y la bieleta gira libre.
7. **Ruedas delanteras**: la rueda se monta en la mangueta con M3 × 20 desde fuera, igual que en la v1, roscando en el agujero del eje de la mangueta.
8. **Comprueba el giro** con la mano: las ruedas deben girar unos 22° a cada lado sin tocar la carrocería.
9. **Techo**: igual que en la v1, con los 4 pasadores.

## Programa: límites del servo
- Centro en 90° y recorrido de **±20°** (de 70° a 110°). Más allá, la bocina y las bieletas llegan a sus topes.
- Con ±20° en el servo, la rueda interior gira 22,4° y la exterior 19,6° (geometría Ackermann). El radio de giro es de unos 35 cm.
- Si el coche no va recto con el servo a 90°, corrígelo con un ajuste fino en el programa (trim) o recolocando la bocina un diente.
- Alimenta el servo a 5 V desde el MP1584, que da hasta 3 A, de sobra para el servo y el ESP32. La señal sale de cualquier GPIO del ESP32‑C3 (por ejemplo, GPIO 4) con PWM de 50 Hz.

## Extras
Parachoques con faros LED, ruedas con banda de goma y bocina impresa: `MONTAJE_extras.md` (placa 4).

## Revisiones
- `revision_v2_1.md` y `revision_v2_2.md` (la 2 es la definitiva; resultado: TODO CORRECTO).
