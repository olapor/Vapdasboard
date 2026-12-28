import { randomUUID } from 'node:crypto';
import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import pg from 'pg';

interface State {
  missing?: boolean;
  onlyAccounts?: boolean;
  postgresPort: number;
  supabaseUrl: string;
}

const control = async (baseURL: string, path = '/') => {
  const url = new URL(baseURL);
  url.port = String(Number(url.port) + 1);
  url.hostname = '127.0.0.1';
  return (await fetch(new URL(path, url))).json();
};

export class Cloud {
  constructor(
    private readonly baseURL: string,
    private readonly state: State,
  ) {}

  get onlyAccounts(): boolean {
    return this.state.onlyAccounts === true;
  }

  readonly supabaseUrl = () => this.state.supabaseUrl;

  /** Consulta directa, con el dueño de las tablas. Para preparar y comprobar. */
  async sql(text: string, values: unknown[] = []): Promise<Record<string, unknown>[]> {
    const client = new pg.Client({
      host: '127.0.0.1',
      port: this.state.postgresPort,
      user: 'supabase_admin',
      database: 'postgres',
    });
    await client.connect();
    try {
      return (await client.query<Record<string, unknown>>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  async mail(to: string): Promise<{ count: number; text?: string }> {
    return (await control(this.baseURL, `/correo?correo=${encodeURIComponent(to)}`)) as {
      count: number;
      text?: string;
    };
  }

  /** Claves de los objetos que hay en el almacén. */
  async objects(): Promise<string[]> {
    return (await control(this.baseURL, '/bucket')) as string[];
  }

  /** Lo que ha llegado a las redes de mentira. */
  async networks(): Promise<{
    videos: {
      bytes: number;
      expected: number;
      snippet: Record<string, unknown>;
      status: Record<string, unknown>;
    }[];
    posts: { info: Record<string, unknown>; bytes: number; total: number }[];
    replies: { parent: string; text: string }[];
  }> {
    return (await control(this.baseURL, '/redes')) as Awaited<ReturnType<Cloud['networks']>>;
  }

  /** Lo que ha recibido el sustituto de la API de Claude que contenga ese texto. */
  async claudeCalls(containing: string): Promise<{ system: string; data: object }[]> {
    const calls = (await control(this.baseURL, '/claude')) as { system: string; data: object }[];
    return calls.filter((call) => JSON.stringify(call).includes(containing));
  }

  /** Suscripción vigente sin pasar por la página de pago, que tiene sus propias pruebas. */
  async subscribe(email: string, plan: 'creator' | 'pro' | 'studio'): Promise<string> {
    const [user] = await this.sql('select id from auth.users where email = $1', [email]);
    const id = String(user?.['id']);
    const mark = randomUUID().replaceAll('-', '');
    await this.sql('select public.link_stripe_customer($1, $2)', [id, `cus_${mark}`]);
    await this.sql(
      `select public.apply_subscription_event($1, 'customer.subscription.created', now(), $2, $3, $4,
         'active', now() + interval '30 days', false)`,
      [`evt_${mark}`, `cus_${mark}`, `sub_${mark}`, plan],
    );
    return id;
  }

  /** Enlace del último correo, cuando haya llegado el número `count`. */
  async link(to: string, count = 1): Promise<string> {
    await expect.poll(async () => (await this.mail(to)).count).toBe(count);
    const link = /href="([^"]+)"/.exec((await this.mail(to)).text ?? '')?.[1];
    if (!link) throw new Error('El correo no lleva enlace');
    return link;
  }
}

export const test = base.extend<{ cloud: Cloud }>({
  /** El tutorial tiene su propia prueba: en las demás, taparía la pantalla. */
  context: async ({ context }, provide) => {
    await context.addInitScript(() => localStorage.setItem('framecut-tutorial', '1'));
    await provide(context);
  },
  cloud: async ({ baseURL }, provide) => {
    const state = (await control(baseURL ?? '')) as State;
    base.skip(state.missing === true, 'No hay servicios de nube en este equipo');
    await provide(new Cloud(baseURL ?? '', state));
  },
});
export { expect };

export const newEmail = () => `persona-${randomUUID().slice(0, 8)}@pruebas.example`;
export const PASSWORD = 'una frase de paso';

export async function submitCredentials(
  page: Page,
  action: string,
  email: string,
  password: string,
) {
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: action, exact: true }).click();
}

/** Alta completa, con su correo. Deja la sesión abierta en `/cuenta`. */
export async function signUp(page: Page, cloud: Cloud, email = newEmail()): Promise<string> {
  await page.goto('/registro');
  await submitCredentials(page, 'Crear cuenta', email, PASSWORD);
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  await page.goto(await cloud.link(email));
  await expect(page).toHaveURL(/\/cuenta/);
  return email;
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/entrar');
  await submitCredentials(page, 'Entrar', email, password);
}
