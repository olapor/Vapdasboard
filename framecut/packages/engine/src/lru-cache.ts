/** Caché acotada por peso: al superar el límite, libera primero lo que lleva más tiempo sin usarse. */
export class LruCache<T> {
  private readonly entries = new Map<string, { value: T; weight: number }>();
  private total = 0;

  constructor(
    private readonly limit: number,
    private readonly release: (value: T) => void = () => undefined,
    /** Lo que está en uso no se libera, aunque se supere el límite. */
    private readonly inUse: (key: string) => boolean = () => false,
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  find(matches: (value: T) => boolean): T | undefined {
    for (const [key, { value }] of this.entries) if (matches(value)) return this.get(key);
    return undefined;
  }

  /** Lo recién añadido nunca se libera, aunque por sí solo supere el límite. */
  set(key: string, value: T, weight = 1): void {
    this.delete(key);
    this.replace(key, value, weight);
  }

  /** Como `set`, pero sin liberar el valor anterior de la misma clave. */
  replace(key: string, value: T, weight = 1): void {
    this.total -= this.entries.get(key)?.weight ?? 0;
    this.entries.delete(key);
    this.entries.set(key, { value, weight });
    this.total += weight;
    for (const oldest of this.entries.keys()) {
      if (this.total <= this.limit || oldest === key) break;
      if (!this.inUse(oldest)) this.delete(oldest);
    }
  }

  delete(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.total -= entry.weight;
    this.release(entry.value);
  }

  clear(): void {
    for (const key of [...this.entries.keys()]) this.delete(key);
  }
}
