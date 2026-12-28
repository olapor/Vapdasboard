import { cloudConfig } from '@/server/cloud';
import { signInMethods } from '@/features/account/providers';
import { currentUser } from '@/server/session';

const noStore = { 'cache-control': 'private, no-store' };

/** Las pantallas que se guardan para usarse sin conexión preguntan aquí quién ha entrado. */
export async function GET() {
  if (!cloudConfig().accounts) return new Response(null, { status: 404 });
  try {
    const user = await currentUser();
    return Response.json(
      {
        account: user && {
          id: user.id,
          email: user.email ?? '',
          passkeys: (await signInMethods()).passkeys,
        },
      },
      { headers: noStore },
    );
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers: noStore });
  }
}
