Eres Claude Code y estás en mi PC con Windows (marleypc). Mi impresora 3D **Creality Ender 3 V2 Neo** (firmware de serie, Marlin) está conectada a este PC por **USB**. Háblame siempre en español.

## Objetivo
Mandar a la impresora por USB el G-code `llavero_G7_costal_60mm_13mm_soportes_M600.gcode` y dejarlo imprimiendo, sin que yo tenga que hacer nada más que los cambios de filamento.

## Contexto
- Es un llavero "Soy del G7" con un costal de Semana Santa en relieve por las dos caras: 60 × 30,7 × 13,1 mm, una sola pieza con soportes por debajo. PLA a 200 °C (210 °C la 1.ª capa) y cama a 60 °C. Dura unas 4 h 30 min y tiene 138 capas.
- El G-code ya está laminado y revisado. **No lo modifiques ni lo vuelvas a laminar.** Hace home (G28) y nivelado automático con el CR Touch (G29) al empezar.
- **Empieza con filamento BLANCO.** Tiene dos cambios de filamento con `M600`:
  - Capa 22 (Z = 1,88 mm), a los ~30 min: **blanco → morado**.
  - Capa 124 (Z = 11,48 mm), a las ~4 h 15 min: **morado → blanco**.
  - Antes de cada M600 la impresora pita (M300), aparca el cabezal (X5 Y200), sube 10 mm y espera a que yo pulse en su pantalla. Mientras espera, el firmware no contesta "ok". Es normal: **no lo tomes como un error ni reenvíes nada.**
- El archivo está en el repositorio privado de GitHub `olapor/Vapdasboard`, rama `claude/kind-brahmagupta-1x3sqe`, ruta `llavero_g7/v3/llavero_G7_costal_60mm_13mm_soportes_M600.gcode`.

## Pasos
1. **Consigue el archivo.** Búscalo primero en `%USERPROFILE%\Downloads` (Descargas). Si no está, descárgalo del repositorio con `gh` o `git`, usando mi sesión de GitHub de este PC: por ejemplo, `gh api repos/olapor/Vapdasboard/contents/llavero_g7/v3/llavero_G7_costal_60mm_13mm_soportes_M600.gcode?ref=claude/kind-brahmagupta-1x3sqe -H "Accept: application/vnd.github.raw" > llavero.gcode`, o un `git clone` de esa rama. Comprueba que tiene unas 750 000 líneas y exactamente 2 líneas que empiezan por `M600`.
2. **Busca el puerto COM** de la impresora: el dispositivo serie USB CH340 o similar. Por ejemplo, con `python -m serial.tools.list_ports -v` o en el Administrador de dispositivos. Si hay un programa ocupando el puerto (Creality Print, Cura, Pronterface…), dime cuál es en vez de cerrarlo.
3. **Instala pyserial** si falta: `pip install pyserial`.
4. **Evita que el PC se suspenda** mientras imprime, para que no se corte el USB. Hazlo solo durante la impresión, por ejemplo con `powercfg /change standby-timeout-ac 0`, y apunta el valor anterior para restaurarlo al terminar.
5. **Escribe un script de Python que envíe el G-code** a 115200 baudios:
   - Abre el puerto y espera unos 3 s, porque la placa se reinicia al conectar. Descarta lo que llegue al principio.
   - Manda **una línea cada vez**: quita los comentarios (`;…`) y las líneas vacías, y **espera el `ok`** antes de mandar la siguiente.
   - Ignora las respuestas `echo:busy: processing`, `echo:busy: paused for user`, los informes de temperatura (`T:` / `B:`) y los mensajes `echo:`. Sigue esperando el `ok` **sin límite de tiempo**: M109, M190, G29 y sobre todo M600 pueden tardar minutos.
   - Si recibe `Resend: N`, reenvía esa línea. Usa números de línea y checksum (`N… *cs`), con `M110 N0` al principio.
   - Si recibe `Error:` de temperatura, `Printer halted` o `kill`, **para y avísame**.
   - Guarda un registro con el número de línea enviada y la última capa (las líneas `;CAPA_INICIO` del G-code; guárdalas para el registro aunque no las mandes) en `impresion_log.txt`.
   - Lánzalo en **segundo plano**, para que siga aunque la conversación termine, y dime cómo ver el progreso.
6. **Avísame en cada M600** ("Toca cambiar a MORADO" o "Toca cambiar a BLANCO"). Recuérdame: sacar el filamento, meter el nuevo, purgar 100–150 mm hasta que salga el color limpio, quitar el hilo con pinzas y pulsar **Continuar** en la pantalla de la impresora. El script tiene que seguir solo cuando yo pulse.
7. Al terminar, dime el tiempo total y restaura la suspensión del PC.

## Reglas
- No cambies ajustes del firmware ni guardes nada en la EEPROM (nada de `M500`).
- Si algo falla antes de empezar a imprimir (no encuentras el puerto, el archivo o pyserial no se instala), dime exactamente qué pasa y qué necesitas.
- Antes de lanzarlo, recuérdame una sola vez: **¿está cargado el filamento BLANCO y la cama limpia?** Si yo ya he dicho que sí en este mensaje, no preguntes y lánzalo.

Filamento blanco cargado y cama limpia: **SÍ**. Lánzalo directamente.
