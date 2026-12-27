import 'server-only';
import { z } from 'zod';
import { cloudConfig } from './cloud';
import { currentUser, sessionClient } from './session';
import { createAdminClient } from './supabase';

const partSchema = z.object({
  product_id: z.string(),
  position: z.int(),
  kind: z.enum(['lesson', 'download']),
  title: z.string(),
  sample: z.boolean(),
  file_name: z.string().nullable(),
});
export type ShopPart = z.infer<typeof partSchema>;

const COLUMNS = 'product_id, position, kind, title, sample, file_name';

export const shopIsOpen = () => cloudConfig().accounts !== undefined;

/** Índice de lo que contiene cada producto, sin el contenido. */
export async function readParts(productId?: string): Promise<ShopPart[]> {
  const query = createAdminClient().from('shop_files').select(COLUMNS).order('position');
  const { data, error } = await (productId ? query.eq('product_id', productId) : query);
  if (error) throw new Error(`No se pudo leer la tienda (${error.code})`);
  return z.array(partSchema).parse(data);
}

/** Productos comprados y no devueltos por quien ha entrado. Los filtra RLS. */
export async function readOwned(): Promise<ReadonlySet<string>> {
  if (!(await currentUser())) return new Set();
  const { data, error } = await (
    await sessionClient()
  )
    .from('purchases')
    .select('product_id')
    .is('refunded_at', null)
    .overrideTypes<{ product_id: string }[], { merge: false }>();
  if (error) throw new Error(`No se pudieron leer las compras (${error.code})`);
  return new Set(data.map(({ product_id: id }) => id));
}

/** Una parte con su contenido, solo si es gratis o está comprada. */
export async function openPart(productId: string, position: string) {
  if (!shopIsOpen() || !/^\d{1,3}$/.test(position)) return undefined;
  const parts = await readParts(productId);
  const part = parts.find((item) => item.position === Number(position));
  if (!part || !(part.sample || (await readOwned()).has(productId))) return undefined;
  const { data, error } = await createAdminClient()
    .from('shop_files')
    .select('body')
    .eq('product_id', productId)
    .eq('position', part.position)
    .single<{ body: string }>();
  if (error) throw new Error(`No se pudo leer el contenido (${error.code})`);
  return { part, body: data.body, parts };
}
