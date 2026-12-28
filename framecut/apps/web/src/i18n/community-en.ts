import type { communityEs } from './community-es';

export const communityEn: typeof communityEs = {
  community: {
    title: 'Community',
    intro:
      'Ask which title or thumbnail works best, vote on other people’s and share your recipes.',
    loading: 'Loading…',
    off: 'The community needs accounts, and they are turned off in this installation.',
    soon: 'The community opens soon. Meanwhile, everything else is in “Create”.',
    signIn: 'Sign in to vote, ask and share recipes.',
    signInAction: 'Sign in',

    join: {
      title: 'Choose your alias',
      body: 'It is the only thing others will see. Your email and your name are not shown.',
      alias: 'Alias',
      aliasHint:
        '3 to 24 characters: unaccented letters, numbers, dots and hyphens. Don’t use your full name. You can’t change it later.',
      accept: 'I have read the rules and accept them',
      submit: 'Join the community',
    },
    rulesTitle: 'Community rules',
    rules: [
      'Treat others with respect.',
      'Don’t ask for or offer to trade subscriptions, views or likes.',
      'Don’t post other people’s personal data.',
      'Don’t upload images of minors without their family’s permission.',
      'Don’t copy other people’s content.',
    ],
    rulesNote:
      'Anything reported by three people is hidden until it is reviewed. There are no messages or comments.',

    signedAs: (alias) => `You take part as ${alias}.`,
    sections: 'Community sections',
    tabs: { vote: 'Vote', polls: 'My polls', recipes: 'Recipes' },
    settings: 'Rules and blocked people',
    blockedTitle: 'Blocked people',
    noBlocked: 'You haven’t blocked anyone.',
    unblock: 'Unblock',
    unblockName: (alias) => `Unblock ${alias}`,

    niche: 'Niche',
    chooseNiche: 'Choose a niche',
    allNiches: 'All niches',
    by: (alias) => `By ${alias}`,
    option: { a: 'Option A', b: 'Option B' },
    votes: (count) => (count === 0 ? 'No votes yet' : count === 1 ? '1 vote' : `${count} votes`),

    vote: {
      title: 'Which one would you click?',
      hint: 'Tap the one you would open. The result shows after you vote.',
      chosen: { a: 'You chose option A.', b: 'You chose option B.' },
      next: 'Next',
      empty: 'No polls waiting',
      emptyBody: 'When someone asks something new, it will show up here. You can ask too.',
      emptyNiche: 'No polls waiting in this niche',
      emptyNicheBody: 'Try all niches or come back later.',
      ask: 'Create poll',
      check: 'Check again',
    },

    polls: {
      create: 'Create poll',
      empty: 'You haven’t asked anything yet',
      emptyBody:
        'Add two titles or two thumbnails and the community will say which one they’d click.',
      kind: 'What you compare',
      kinds: { titles: 'Two titles', thumbnails: 'Two thumbnails' },
      question: 'Question',
      defaultQuestion: 'Which one would you click?',
      titles: { a: 'Title A', b: 'Title B' },
      choose: { a: 'Choose thumbnail A', b: 'Choose thumbnail B' },
      change: { a: 'Change thumbnail A', b: 'Change thumbnail B' },
      imagesHint:
        'They are made smaller on your device before they are sent, without the location or other photo data.',
      missingImages: 'Choose both thumbnails.',
      publish: 'Publish poll',
      published: 'Poll published.',
      votesNeeded: (count) =>
        count === 1
          ? 'Vote on one more from someone else and you can publish yours.'
          : `Vote on ${count} from other people and you can publish yours.`,
      goVote: 'Go and vote',
    },

    recipes: {
      share: 'Share my recipe',
      shareTitle: 'Your current recipe',
      shareHint: 'It is the one you have in Automate. The headline and your handle are not shared.',
      name: 'Recipe name',
      namePlaceholder: 'Vertical interviews',
      description: 'What it is for',
      descriptionPlaceholder: 'For long talks: removes pauses and adds captions',
      publish: 'Publish recipe',
      published: 'Recipe published.',
      empty: 'No shared recipes yet',
      emptyBody: 'Set yours up in Automate and share it so others can use it with one tap.',
      use: 'Use recipe',
      useName: (name) => `Use recipe: ${name}`,
      mine: 'Yours',
      uses: (count) =>
        count === 0
          ? 'Nobody has used it yet'
          : count === 1
            ? 'Used by 1 person'
            : `Used by ${count} people`,
      more: 'Show more recipes',
    },

    hidden: 'Hidden by reports until it is reviewed. Only you can see it.',
    postsLeft: 'You have reached the limit of 5 posts in 24 hours. Come back later.',
    cancel: 'Cancel',

    options: (name) => `Options for “${name}”`,
    report: {
      action: 'Report',
      title: 'Report post',
      reason: 'Reason',
      reasons: {
        spam: 'Advertising or trading subscriptions',
        disrespect: 'Disrespectful',
        'personal-data': 'Shows personal data',
        minors: 'Images of minors without permission',
        copied: 'Copies someone else’s content',
        other: 'Something else against the rules',
      },
      note: 'Whoever posted it won’t know who reported it.',
      submit: 'Send report',
      done: 'Report sent. You won’t see that post again.',
    },
    block: {
      action: (alias) => `Block ${alias}`,
      title: (alias) => `Block ${alias}?`,
      body: 'You won’t see what they post and they won’t see yours. They aren’t told, and you can undo it any time.',
      confirm: 'Block',
      done: (alias) => `You have blocked ${alias}.`,
    },
    remove: {
      action: 'Delete',
      title: (name) => `Delete “${name}”?`,
      body: 'It disappears for everyone and can’t be recovered.',
      confirm: 'Delete post',
      done: 'Post deleted.',
    },

    errors: {
      invalid_alias:
        'That alias isn’t valid. Use 3 to 24 unaccented letters, numbers, dots or hyphens.',
      alias_taken: 'That alias isn’t available. Try another one.',
      alias_is_personal:
        'That alias is your name or your email’s. Choose one that doesn’t identify you.',
      rules_not_accepted: 'You need to accept the rules to join.',
      already_member: 'You already have an alias. Reload the page.',
      votes_needed: 'Before posting another one, vote on three from other people.',
      daily_limit: 'You have reached today’s limit. Come back tomorrow.',
      post_not_found: 'That post is no longer available.',
      member_not_found: 'That person is no longer in the community.',
      invalid_image: 'That image couldn’t be read. Try a JPG or PNG.',
      image_too_large: 'That image is too large. Try another one.',
      invalid_request: 'Check the fields: something is missing or too long.',
      not_authenticated: 'Your session has expired. Sign in again.',
      offline: 'You’re offline.',
      unavailable: 'The community isn’t responding. Try again in a while.',
    },
  },
};
