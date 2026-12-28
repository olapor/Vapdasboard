import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outcomes, socket, TestDatabase } from './postgres/database';

interface Author {
  id: string;
  alias: string;
}
interface Poll {
  id: string;
  question: string;
  author: Author;
}
interface Recipe extends Poll {
  name: string;
  recipe: Record<string, unknown>;
  uses: number;
  mine: boolean;
  hidden: boolean;
  createdAt: string;
}
interface Me {
  alias: string | null;
  votesNeeded: number;
  postsLeft: number;
  blocked: Author[];
}

const TABLES = [
  'members',
  'polls',
  'poll_images',
  'votes',
  'recipes',
  'recipe_uses',
  'reports',
  'blocks',
  'activity',
].map((name) => `community_${name}`);

const JPEG = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(200, 7)]);
const WEBP = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.alloc(200, 7)]);

describe.skipIf(!socket)('comunidad', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await TestDatabase.create();
  });
  afterAll(() => db.close());

  let aliases = 0;
  /** Cada prueba usa su nicho, para no ver las votaciones de las demás. */
  let niches = 0;
  const newNiche = () => `prueba-${String.fromCharCode(97 + niches++)}`;

  /** Acciones de una persona, con la misma identidad que le daría PostgREST. */
  function person(owner: string) {
    const call = async <T>(name: string, args: Record<string, unknown> = {}) =>
      (await db.caller('authenticated', owner)(`community_${name}`, args)) as T;
    return {
      owner,
      join: (alias: string, accept = true) =>
        call('join', { p_alias: alias, p_accept_rules: accept }),
      me: () => call<Me>('me'),
      toVote: (niche: string) => call<Poll[]>('polls_to_vote', { p_niche: niche }),
      vote: (poll: string, option = 'a') => call('vote', { p_poll: poll, p_option: option }),
      results: (poll: string) => call('poll_results', { p_poll: poll }),
      ask: (niche: string, changes: Record<string, unknown> = {}) =>
        call<string>('create_poll', {
          p_kind: 'titles',
          p_question: '¿Cuál pinchas?',
          p_niche: niche,
          p_option_a: 'Tres ingredientes',
          p_option_b: 'Diez minutos',
          ...changes,
        }),
      myPolls: () => call<Record<string, unknown>[]>('my_polls'),
      image: (poll: string, option = 'a') =>
        call<{ type: string; data: string }>('poll_image', { p_poll: poll, p_option: option }),
      share: (name = 'Mi receta', recipe: unknown = { format: 'vertical' }) =>
        call<string>('share_recipe', {
          p_name: name,
          p_description: 'Para hablar a cámara',
          p_recipe: JSON.stringify(recipe),
        }),
      recipes: (before: string | null = null) =>
        call<Recipe[]>('recipe_list', { p_before: before }),
      use: (recipe: string) => call('use_recipe', { p_recipe: recipe }),
      report: (kind: string, post: string, reason = 'spam') =>
        call('report', { p_kind: kind, p_post: post, p_reason: reason }),
      block: (member: string) => call('block', { p_member: member }),
      unblock: (member: string) => call('unblock', { p_member: member }),
      remove: (kind: string, post: string) => call('delete_post', { p_kind: kind, p_post: post }),
    };
  }
  type Person = ReturnType<typeof person>;

  async function member(): Promise<Person> {
    const someone = person(await db.signUp());
    await someone.join(`persona${++aliases}`);
    return someone;
  }
  const members = (count: number) => Promise.all(Array.from({ length: count }, member));
  const publicId = async ({ owner }: Person) => {
    const { rows } = await db.owner.query<{ public_id: string }>(
      'select public_id from public.community_members where owner_id = $1',
      [owner],
    );
    return rows[0]?.public_id ?? '';
  };
  /** Sin pasar por el requisito de votar antes, que tiene su propia prueba. */
  async function ask(author: Person, niche: string, changes?: Record<string, unknown>) {
    await db.owner.query(
      'update public.community_members set votes_since_poll = 3 where owner_id = $1',
      [author.owner],
    );
    return author.ask(niche, changes);
  }

  it('nadie toca las tablas directamente, y todas tienen RLS', async () => {
    const { rows } = await db.owner.query<{ name: string; rls: boolean }>(
      `select relname as name, relrowsecurity as rls from pg_class
       where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'community%'`,
    );
    expect(rows.map(({ name }) => name).sort()).toEqual([...TABLES].sort());
    expect(rows.every(({ rls }) => rls)).toBe(true);
    const { owner } = await member();
    for (const table of TABLES) {
      for (const sql of [
        `select 1 from ${table}`,
        `insert into ${table} default values`,
        `delete from ${table}`,
      ]) {
        for (const role of ['authenticated', 'anon', 'service_role'] as const) {
          await expect(db.as(role, owner, sql), `${role}: ${sql}`).rejects.toThrow('denied');
        }
      }
    }
    await expect(
      db.as('authenticated', owner, 'select * from community_review_queue()'),
    ).rejects.toThrow('denied');
  });

  it('para entrar hace falta un alias libre y aceptar las normas', async () => {
    const ana = person(await db.signUp());
    expect(await ana.me()).toMatchObject({ alias: null });
    await expect(ana.toVote('food')).rejects.toMatchObject({ code: 'not_a_member', status: 403 });
    await expect(ana.join('Ana_V', false)).rejects.toThrow('rules_not_accepted');
    for (const alias of ['an', 'a'.repeat(25), 'ana@correo.es', 'ana vega', '_ana', 'аna']) {
      await expect(ana.join(alias), alias).rejects.toThrow('invalid_alias');
    }
    await expect(ana.join('Framecut_oficial')).rejects.toThrow('alias_taken');
    await ana.join('Ana_V');
    expect(await ana.me()).toMatchObject({ alias: 'Ana_V', postsLeft: 5, blocked: [] });
    await expect(ana.join('Otra')).rejects.toThrow('already_member');
    const other = person(await db.signUp());
    await expect(other.join('ANA_v')).rejects.toMatchObject({ code: 'alias_taken', status: 409 });
    await expect(db.caller('authenticated')('community_me', {})).rejects.toMatchObject({
      status: 401,
    });
  });

  it('el alias no puede ser el nombre del perfil ni el del correo', async () => {
    const ana = person(await db.signUp());
    await db.owner.query(`update auth.users set email = 'ana.vega@correo.es' where id = $1`, [
      ana.owner,
    ]);
    await db.owner.query(
      `update public.profiles set display_name = 'Ana Vega Ruiz' where user_id = $1`,
      [ana.owner],
    );
    await expect(ana.join('Ana.Vega')).rejects.toThrow('alias_is_personal');
    await expect(ana.join('anavega_ruiz')).rejects.toThrow('alias_is_personal');
    await ana.join('cocina_facil');
  });

  it('los resultados no se ven hasta votar, salvo su autor', async () => {
    const [author, voter, third] = (await members(3)) as [Person, Person, Person];
    const niche = newNiche();
    const poll = await ask(author, niche);
    await third.vote(poll, 'b');
    const [listed] = await voter.toVote(niche);
    expect(Object.keys(listed ?? {}).sort()).toEqual(
      ['author', 'id', 'kind', 'niche', 'optionA', 'optionB', 'question'].sort(),
    );
    await expect(voter.results(poll)).rejects.toMatchObject({ code: 'vote_first', status: 403 });
    expect(await author.results(poll)).toEqual({ a: 0, b: 1, mine: null });
    expect(await author.myPolls()).toMatchObject([
      { id: poll, votes: { a: 0, b: 1 }, hidden: false },
    ]);
    expect(await voter.vote(poll, 'a')).toEqual({ a: 1, b: 1, mine: 'a' });
    expect(await voter.results(poll)).toEqual({ a: 1, b: 1, mine: 'a' });
    expect(await voter.toVote(niche)).toEqual([]);
    expect(await voter.myPolls()).toEqual([]);
  });

  it('un voto por persona, y ninguno a lo propio', async () => {
    const [author, voter] = (await members(2)) as [Person, Person];
    const niche = newNiche();
    const poll = await ask(author, niche);
    expect((await outcomes([voter.vote(poll, 'a'), voter.vote(poll, 'b')])).sort()).toEqual([
      'already_voted',
      'ok',
    ]);
    await expect(voter.vote(poll, 'b')).rejects.toMatchObject({ status: 409 });
    await expect(author.vote(poll)).rejects.toMatchObject({ code: 'own_post', status: 403 });
    expect(await author.toVote(niche)).toEqual([]);
    await expect(voter.vote(poll, 'c')).rejects.toThrow('invalid_request');
    await expect(voter.vote(randomUUID())).rejects.toThrow('post_not_found');
    expect(await db.count('community_votes', 'poll_id = $1', [poll])).toBe(1);
  });

  it('las miniaturas: solo JPEG o WebP y hasta 150 KB', async () => {
    const [author, voter] = (await members(2)) as [Person, Person];
    const niche = newNiche();
    const images = (a: Buffer, b: Buffer) => ({
      p_kind: 'thumbnails',
      p_option_a: a.toString('base64'),
      p_option_b: b.toString('base64'),
    });
    const poll = await ask(author, niche, images(JPEG, WEBP));
    const [listed] = await voter.toVote(niche);
    expect(listed).toMatchObject({ kind: 'thumbnails', optionA: null, optionB: null });
    const first = await voter.image(poll);
    expect(first.type).toBe('image/jpeg');
    expect(Buffer.from(first.data, 'base64')).toEqual(JPEG);
    expect((await voter.image(poll, 'b')).type).toBe('image/webp');

    const tooBig = Buffer.concat([JPEG, Buffer.alloc(153_600)]);
    for (const wrong of [tooBig, Buffer.from('<svg onload="alert(1)"/>'), Buffer.alloc(0)]) {
      await expect(ask(author, niche, images(JPEG, wrong))).rejects.toThrow('invalid_request');
    }
    await expect(
      ask(author, niche, { ...images(JPEG, JPEG), p_option_b: 'no es base64' }),
    ).rejects.toThrow('invalid_request');
    expect(await db.count('community_polls', 'niche = $1', [niche])).toBe(1);
  });

  it('una votación mal escrita no se guarda', async () => {
    const author = await member();
    const niche = newNiche();
    for (const changes of [
      { p_question: '  ' },
      { p_question: 'x'.repeat(121) },
      { p_option_a: 'dos\nlíneas' },
      { p_option_b: null },
      { p_kind: 'otra' },
      { p_niche: 'Con Espacios' },
    ]) {
      await expect(ask(author, niche, changes)).rejects.toThrow('invalid_request');
    }
    expect((await author.me()).postsLeft).toBe(5);
  });

  it('con tres denuncias de personas distintas se oculta hasta que se revisa', async () => {
    const [author, ...others] = (await members(6)) as [Person, ...Person[]];
    const [one, two, three, voter] = others as [Person, Person, Person, Person];
    const niche = newNiche();
    const poll = await ask(author, niche);
    const recipe = await author.share('Receta denunciada');
    const sees = async (someone: Person) => [
      (await someone.toVote(niche)).length,
      (await someone.recipes()).filter(({ id }) => id === recipe).length,
    ];
    await expect(author.report('poll', poll)).rejects.toThrow('own_post');
    await expect(one.report('poll', poll, 'inventada')).rejects.toThrow('invalid_request');
    for (const someone of [one, one, one, two]) {
      await someone.report('poll', poll);
      await someone.report('recipe', recipe, 'copied');
    }
    // Quien denuncia deja de verlo; los demás, todavía no.
    expect(await sees(one)).toEqual([0, 0]);
    expect(await sees(voter)).toEqual([1, 1]);
    await three.report('poll', poll, 'minors');
    await three.report('recipe', recipe);
    expect(await sees(voter)).toEqual([0, 0]);
    await expect(voter.vote(poll)).rejects.toThrow('post_not_found');
    await expect(voter.image(poll)).rejects.toThrow('post_not_found');
    expect(await author.myPolls()).toMatchObject([{ id: poll, hidden: true }]);
    expect((await author.recipes()).find(({ id }) => id === recipe)?.hidden).toBe(true);

    const queue = await db.as('service_role', null, 'select * from community_review_queue()');
    expect(queue).toMatchObject([
      { kind: 'poll', id: poll, reasons: ['spam', 'spam', 'minors'], hidden: true },
      { kind: 'recipe', id: recipe, hidden: true },
    ]);
    const review = db.caller('service_role');
    await review('community_review', { p_kind: 'poll', p_post: poll, p_keep: true });
    await review('community_review', { p_kind: 'recipe', p_post: recipe, p_keep: false });
    expect(await sees(voter)).toEqual([1, 0]);
    // Una denuncia más no la vuelve a ocultar: las anteriores ya se revisaron.
    await (others[4] as Person).report('poll', poll);
    expect(await sees(voter)).toEqual([1, 0]);
  });

  it('tres denuncias a la vez también la ocultan', async () => {
    const [author, ...others] = (await members(4)) as [Person, ...Person[]];
    const poll = await ask(author, newNiche());
    await Promise.all(others.map((someone) => someone.report('poll', poll)));
    expect(await db.count('community_polls', 'id = $1 and hidden_at is not null', [poll])).toBe(1);
  });

  it('bloquear oculta lo de los dos, y se puede deshacer', async () => {
    const [ana, berto] = (await members(2)) as [Person, Person];
    const niche = newNiche();
    const polls = [await ask(ana, niche), await ask(berto, niche)] as const;
    const recipes = [await ana.share('De Ana'), await berto.share('De Berto')] as const;
    const [listed] = await ana.toVote(niche);
    await ana.block(listed?.author.id ?? '');
    for (const [someone, theirs] of [[ana, 1] as const, [berto, 0] as const]) {
      expect(await someone.toVote(niche)).toEqual([]);
      expect((await someone.recipes()).map(({ id }) => id)).not.toContain(recipes[theirs]);
      await expect(someone.vote(polls[theirs])).rejects.toThrow('post_not_found');
      await someone.use(recipes[theirs]);
    }
    expect(await db.count('community_recipe_uses')).toBe(0);
    expect((await ana.me()).blocked).toEqual([listed?.author]);
    // El bloqueado no se entera, ni puede deshacerlo.
    expect((await berto.me()).blocked).toEqual([]);
    await berto.unblock(await publicId(ana));
    expect(await berto.toVote(niche)).toEqual([]);
    await ana.unblock(await publicId(berto));
    expect(await berto.toVote(niche)).toHaveLength(1);
    expect(await ana.toVote(niche)).toHaveLength(1);
    await expect(ana.block(await publicId(ana))).rejects.toThrow('member_not_found');
    // El identificador de la cuenta no sirve para nada aquí.
    await expect(ana.block(berto.owner)).rejects.toThrow('member_not_found');
  });

  it('recetas: se comparten sin titular ni usuario, y cada persona cuenta una vez', async () => {
    const [author, other] = (await members(2)) as [Person, Person];
    const secret = { format: 'square', title: 'Mi titular', handle: '@miusuario' };
    const recipe = await author.share('Cuadrada', secret);
    await other.use(recipe);
    await other.use(recipe);
    await author.use(recipe);
    const seen = (await other.recipes()).find(({ id }) => id === recipe);
    expect(seen).toMatchObject({ name: 'Cuadrada', uses: 1, mine: false, hidden: false });
    expect(seen?.recipe).toEqual({ format: 'square', title: '', handle: '' });
    expect((await other.recipes(seen?.createdAt)).map(({ id }) => id)).not.toContain(recipe);
    for (const wrong of [[1], 'texto', { relleno: 'x'.repeat(2000) }]) {
      await expect(author.share('Receta mala', wrong)).rejects.toThrow('invalid_request');
    }
  });

  it('no sale el identificador de la cuenta ni el correo', async () => {
    const [author, other] = (await members(2)) as [Person, Person];
    const niche = newNiche();
    await db.owner.query(`update auth.users set email = 'secreto@correo.es' where id = $1`, [
      author.owner,
    ]);
    const poll = await ask(author, niche);
    await author.share();
    const answers = [await other.toVote(niche), await other.recipes(), await other.vote(poll)];
    await other.block(await publicId(author));
    answers.push(await other.me(), await author.me(), await author.myPolls());
    const text = JSON.stringify(answers);
    expect(text).toContain(await publicId(author));
    for (const secret of [author.owner, other.owner, 'secreto']) expect(text).not.toContain(secret);
  });

  it('cinco publicaciones al día, contando las borradas', async () => {
    const author = await member();
    for (let index = 0; index < 5; index++) {
      await author.remove('recipe', await author.share());
    }
    expect((await author.me()).postsLeft).toBe(0);
    await expect(author.share()).rejects.toMatchObject({ code: 'daily_limit', status: 429 });
    await expect(ask(author, newNiche())).rejects.toThrow('daily_limit');
    await db.owner.query(
      `update public.community_activity set created_at = now() - interval '25 hours'
       where owner_id = $1`,
      [author.owner],
    );
    await author.share();
    expect((await author.me()).postsLeft).toBe(4);

    const racer = await member();
    const race = await outcomes(Array.from({ length: 8 }, () => racer.share()));
    expect(race.filter((outcome) => outcome === 'ok')).toHaveLength(5);
  });

  it('también hay tope de votos y de denuncias', async () => {
    const [author, voter] = (await members(2)) as [Person, Person];
    const poll = await ask(author, newNiche());
    for (const [kind, count] of Object.entries({ vote: 300, report: 20 })) {
      await db.owner.query(
        `insert into public.community_activity (owner_id, kind)
         select $1, $2 from generate_series(1, $3::integer)`,
        [voter.owner, kind, count],
      );
    }
    await expect(voter.vote(poll)).rejects.toThrow('daily_limit');
    await expect(voter.report('poll', poll)).rejects.toThrow('daily_limit');
  });

  it('cada cual borra lo suyo, y borrar la cuenta se lleva todo', async () => {
    const [author, other] = (await members(2)) as [Person, Person];
    const poll = await ask(author, newNiche());
    const recipe = await author.share();
    await expect(other.remove('poll', poll)).rejects.toThrow('post_not_found');
    await expect(other.remove('recipe', recipe)).rejects.toThrow('post_not_found');
    await other.vote(poll);
    await other.use(recipe);
    await author.remove('poll', poll);
    expect(await db.count('community_votes', 'owner_id = $1', [other.owner])).toBe(0);
    await other.report('recipe', recipe);
    await author.block(await publicId(other));
    await db.deleteAccount(author.owner);
    for (const table of TABLES.filter((name) => name !== 'community_poll_images')) {
      expect(await db.count(table, 'owner_id = $1', [author.owner]), table).toBe(0);
    }
    expect(await db.count('community_recipes', 'id = $1', [recipe])).toBe(0);
  });
});

/** En su propia base de datos: depende de cuántas votaciones haya en total. */
describe.skipIf(!socket)('comunidad: votar antes de preguntar', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await TestDatabase.create();
  });
  afterAll(() => db.close());

  it('hacen falta tres votos desde la última, salvo que no haya tres por votar', async () => {
    const join = async (alias: string) => {
      const call = db.caller('authenticated', await db.signUp());
      await call('community_join', { p_alias: alias, p_accept_rules: true });
      return {
        needed: async () => ((await call('community_me', {})) as Me).votesNeeded,
        vote: (poll: string) => call('community_vote', { p_poll: poll, p_option: 'a' }),
        ask: () =>
          call('community_create_poll', {
            ...{ p_kind: 'titles', p_question: '¿Cuál pinchas?', p_niche: 'food' },
            ...{ p_option_a: 'Uno', p_option_b: 'Otro' },
          }) as Promise<string>,
        remove: (poll: string) => call('community_delete_post', { p_kind: 'poll', p_post: poll }),
      };
    };
    const berto = await join('berto');
    const ana = await join('ana_v');
    // Al principio no hay nada que votar: nadie se queda sin poder empezar.
    const polls = [await berto.ask(), await berto.ask()];
    expect(await ana.needed()).toBe(0);
    const first = await ana.ask();
    for (let index = 0; index < 3; index++) polls.push(await berto.ask());

    expect(await ana.needed()).toBe(3);
    await expect(ana.ask()).rejects.toMatchObject({ code: 'votes_needed', status: 403 });
    // Borrar la anterior no quita el requisito.
    await ana.remove(first);
    expect(await ana.needed()).toBe(3);
    await ana.vote(polls[0] ?? '');
    await ana.vote(polls[1] ?? '');
    expect(await ana.needed()).toBe(1);
    await expect(ana.ask()).rejects.toThrow('votes_needed');
    await ana.vote(polls[2] ?? '');
    expect(await ana.needed()).toBe(0);
    await ana.ask();
  });
});
