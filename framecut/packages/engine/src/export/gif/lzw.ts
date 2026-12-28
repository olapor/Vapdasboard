const MAX_CODES = 4096;
/** Primo, y holgado para 4096 entradas: casi no hay choques. */
const TABLE = 9001;

/** Compresión LZW de GIF: códigos de longitud creciente, en bloques de 255 bytes como mucho. */
export function encodeLzw(pixels: Uint8Array, colorBits: number): Uint8Array<ArrayBuffer> {
  const minimum = Math.max(2, colorBits);
  const clear = 1 << minimum;
  const keys = new Int32Array(TABLE);
  const codes = new Int16Array(TABLE);
  // Como mucho 12 bits por píxel, más las longitudes de los bloques.
  let output = new Uint8Array(1024 + pixels.length);
  let length = 0;
  let blockStart = 0;
  let pending = 0;
  let bits = 0;
  let width = minimum + 1;
  let next = clear + 2;

  const byte = (value: number) => {
    if (length === output.length) {
      const larger = new Uint8Array(output.length * 2);
      larger.set(output);
      output = larger;
    }
    output[length++] = value;
  };
  const openBlock = () => {
    blockStart = length;
    byte(0);
  };
  const closeBlock = () => (output[blockStart] = length - blockStart - 1);
  const data = (value: number) => {
    if (length - blockStart === 256) {
      closeBlock();
      openBlock();
    }
    byte(value);
  };
  const write = (code: number) => {
    pending |= code << bits;
    bits += width;
    while (bits >= 8) {
      data(pending & 255);
      pending >>>= 8;
      bits -= 8;
    }
  };
  const reset = () => {
    write(clear);
    keys.fill(-1);
    width = minimum + 1;
    next = clear + 2;
  };

  byte(minimum);
  openBlock();
  reset();
  let prefix = pixels[0] ?? 0;
  for (let i = 1; i < pixels.length; i++) {
    const pixel = pixels[i] ?? 0;
    const key = (prefix << 8) | pixel;
    let slot = key % TABLE;
    while (keys[slot] !== -1 && keys[slot] !== key) slot = (slot + 1) % TABLE;
    if (keys[slot] === key) {
      prefix = codes[slot] ?? 0;
      continue;
    }
    write(prefix);
    prefix = pixel;
    if (next === MAX_CODES) {
      reset();
      continue;
    }
    keys[slot] = key;
    codes[slot] = next;
    // Quien lee va un código por detrás: la longitud crece al usar el primero que no cabe.
    if (next === 1 << width) width++;
    next++;
  }
  write(prefix);
  // Tras el último dato, el lector ya ha añadido su entrada.
  if (next === 1 << width && width < 12) width++;
  write(clear + 1);
  if (bits > 0) data(pending & 255);
  closeBlock();
  if (length - blockStart > 1) byte(0);
  return output.slice(0, length);
}
