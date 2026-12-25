import { describe, expect, it, vi } from 'vitest';
import { createSupabaseCaller } from './rpc';

const config = { url: 'https://proyecto.supabase.co', secretKey: 'clave' };
const answer = (status: number, body: string) => {
  const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
  return { fetcher, call: createSupabaseCaller(config, fetcher) };
};

describe('llamadas a la API de Supabase', () => {
  it('envía la clave solo en `apikey`', async () => {
    const { fetcher, call } = answer(200, '{"a":1}');
    expect(await call('mi_funcion', { p_x: 1 })).toEqual({ a: 1 });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://proyecto.supabase.co/rest/v1/rpc/mi_funcion');
    expect(init).toMatchObject({ method: 'POST', body: '{"p_x":1}' });
    expect(init?.headers).toEqual({ apikey: 'clave', 'content-type': 'application/json' });
  });

  it('reconoce los rechazos previstos', async () => {
    const { call } = answer(409, '{"code":"PT409","message":"revision_conflict"}');
    await expect(call('f', {})).rejects.toMatchObject({ code: 'revision_conflict', status: 409 });
  });

  it('un fallo imprevisto no arrastra datos al registro', async () => {
    const { call } = answer(400, '{"code":"23514","message":"fila (ana@correo)"}');
    await expect(call('f', {})).rejects.toThrow(/^La base de datos rechazó «f» \(400\)$/);
    await expect(answer(502, '<html>').call('f', {})).rejects.toThrow('502');
  });

  it('admite funciones que no devuelven nada', async () => {
    expect(
      await createSupabaseCaller(config, () =>
        Promise.resolve(new Response(null, { status: 204 })),
      )('f', {}),
    ).toBeNull();
  });
});
