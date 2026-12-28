import { useEffect, useState } from 'react';

/** Resultado de una carga asíncrona por clave, o `undefined` mientras no esté. */
export function useLoaded<T>(load: (id: string) => Promise<T>, id: string): T | undefined {
  const [loaded, setLoaded] = useState<{ id: string; value: T }>();
  useEffect(() => {
    let current = true;
    load(id).then((value) => {
      if (current) setLoaded({ id, value });
    }, console.error);
    return () => {
      current = false;
    };
  }, [load, id]);
  return loaded?.id === id ? loaded.value : undefined;
}
