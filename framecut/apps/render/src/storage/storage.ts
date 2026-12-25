/** Un original accesible como archivo local. */
export interface LocalFile {
  path: string;
  bytes: number;
}

/**
 * De dónde salen los originales de un trabajo. Quien la crea ya la ha limitado a un dueño: `assetId`
 * viene del documento y no basta para saber de quién es el archivo.
 */
export interface MediaSource {
  /**
   * Deja el original en disco y dice dónde. `directory` es la carpeta temporal del trabajo: un almacén
   * remoto lo descarga ahí con su URL firmada; uno local devuelve la ruta que ya tiene. `undefined` si
   * no existe. Cualquier otro fallo se considera pasajero, salvo que sea un `RenderFailure` permanente.
   */
  fetch: (
    assetId: string,
    directory: string,
    signal: AbortSignal,
  ) => Promise<LocalFile | undefined>;
}

export interface MediaStorage {
  /** Originales de un usuario. */
  sources: (ownerId: string) => MediaSource;
  /**
   * Publica un archivo terminado. Debe ser atómico: con esa clave hay un archivo entero o no hay nada.
   * El original deja de hacer falta al volver.
   */
  publish: (path: string, key: string, signal: AbortSignal) => Promise<void>;
  /** Borra una salida. No falla si no existe. */
  remove: (key: string) => Promise<void>;
}
