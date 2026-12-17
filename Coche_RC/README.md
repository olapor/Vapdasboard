# Coche_RC: coche RC deportivo‑todoterreno imprimible en 3D

Para Creality Ender‑3 V2 Neo (cama de 220 × 220 mm, boquilla de 0,4 mm) y PLA blanco. Mide 215 × 117 mm; la pieza 1 tiene 44,8 mm de alto y el coche montado, con las ruedas, unos 74 mm. La altura libre al suelo es de 16 mm.

## Versión 2: dirección por servo
En `v2/` está la versión con dirección: carrocería nueva (pieza 1 v2) y placa 3 con manguetas y bieletas, con un servo SG90/MG90S y geometría Ackermann (giro de ±22°). El techo y las ruedas son los de la v1. Ver `v2/MONTAJE_v2.md` (lista de la compra y montaje) y `v2/revision_v2_2.md`. Los extras (placa 4: parachoques con faros, ruedas con banda y bocina) están en `v2/MONTAJE_extras.md`. `bash scripts/hacer_todo_v2.sh` lo regenera todo.

## Carpetas
- `gcode/`: **los archivos que van a la SD** (`placa1_chasis_carroceria.gcode` y `placa2_techo_y_4_ruedas.gcode`).
- `stl/`: piezas sueltas en orientación de impresión (`pieza1_…`, `pieza2_…`, `pieza3_…`) y las dos placas ya colocadas (`placa1_…`, `placa2_…`). `stl/intermedios/` no se versiona; se regenera con los scripts.
- `render/`: vistas del coche montado, del interior con las cajas de componentes, cortes por los ejes y placas en la cama.
- `revision_1.md`, `revision_2.md`: las dos revisiones completas (la 1 incluye los problemas encontrados y cómo se corrigieron).
- `perfil_ender3v2neo_PLA_0.28.ini`: perfil de PrusaSlicer (oficial Creality, Ender‑3 V2 Neo 0,4 + Generic PLA + 0.28 SUPERDRAFT, con 2 perímetros, gyroid al 8 %, sin soportes, sin balsa, sin falda).
- `MONTAJE.md`: montaje paso a paso.
- `scripts/`: generador (SDF + marching cubes + CSG con manifold3d), colocación en placas, laminado, renders y revisión. `bash scripts/hacer_todo.sh` lo regenera todo.

## Decisiones de diseño
- **Superficies** a partir de campos de distancia (SDF) y marching cubes. A continuación, una "propagación cónica" de arriba abajo (cada capa contiene la de encima erosionada 0,75 × dz) convierte cualquier voladizo en un chaflán de ≤37°.
- **Huecos y encajes** (cavidad, pasos de rueda, cunas, agujeros) con CSG exacto. Los agujeros horizontales son gotas con el vértice hacia arriba. Los pasos de rueda son gotas truncadas cuyo techo plano es un puente de 23,2 mm (límite: 34 mm). PrusaSlicer los marca como "Long bridging extrusions", pero entran en tu regla y se imprimen sin soporte.
- **Cama**: el perfil de PrusaSlicer limita la Ender‑3 V2 Neo a X 5–215 mm. Aquí se usa la cama de 220 × 220 mm que indicaste (la especificación de Creality), porque la carrocería mide 215 mm de largo.
