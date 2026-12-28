/** Descarga un archivo sin cargarlo en memoria. */
export function download(blob: Blob, name: string): void {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  link.click();
  // La descarga ya tiene su propia referencia al archivo.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
