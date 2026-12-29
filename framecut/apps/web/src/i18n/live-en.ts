import type { liveEs } from './live-es';

export const liveEn: typeof liveEs = {
  title: 'Live',
  intro:
    'Listens to the Twitch chat during a stream and notes the moments when it takes off: that is where the clip is.',
  channel: 'Twitch channel',
  placeholder: 'ibai or twitch.tv/ibai',
  add: 'Watch',
  invalid: 'Type the name of the channel or its Twitch address.',
  repeated: 'You are already watching that channel.',
  full: (count) => `You can watch ${count} channels at a time. Remove one to add another.`,
  remove: (name) => `Stop watching ${name}`,
  open: (name) => `Open ${name} on Twitch`,
  status: {
    connecting: 'Connecting to the chat',
    listening: 'Listening',
    offline: 'No connection to the chat. It retries by itself.',
  },
  rate: (count) => `${count} messages per minute`,
  quiet: 'Nobody is typing. The channel may not be live.',
  start: 'Time the stream started',
  startHint: 'With it I can tell you which minute of the recording each moment is at.',
  peaks: 'Moments',
  empty: 'None yet',
  emptyBody:
    'It takes almost a minute to learn what is normal in each chat. After that, moments show up by themselves.',
  moods: {
    laughs: 'Laughter',
    hype: 'Hype',
    clip: 'Asking for a clip',
    surprise: 'Surprise',
    chat: 'Chat taking off',
  },
  times: (times, rate) => `${times} times more chat, ${rate} messages per minute`,
  at: (time) => `at ${time}`,
  recording: (time) => `${time} into the recording`,
  copy: 'Copy the list',
  copied: 'Copied',
  clear: 'Clear',
  removePeak: (time) => `Remove the moment at ${time}`,
  keepOpen:
    'Keep this tab open. To make the clips, download the recording from your Twitch dashboard and open it in Create.',
  create: 'Create the clips',
};
