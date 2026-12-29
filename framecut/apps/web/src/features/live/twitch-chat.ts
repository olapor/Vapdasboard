/** Lectura del chat público de Twitch. Sin cuenta ni clave: solo se escucha. */
const ADDRESS = 'wss://irc-ws.chat.twitch.tv:443';
const LONGEST_WAIT = 30_000;

export type ChatStatus = 'connecting' | 'listening' | 'offline';

/** Lo que se escribe: el nombre, con arroba, o la dirección del canal. */
export function channelName(text: string): string | undefined {
  const name = text
    .trim()
    .replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0]
    ?.toLowerCase();
  return name && /^[a-z0-9][a-z0-9_]{2,24}$/.test(name) ? name : undefined;
}

export type ChatLine =
  | { type: 'message'; channel: string; text: string }
  | { type: 'ping'; text: string }
  | { type: 'joined'; channel: string }
  | { type: 'reconnect' };

/** Una línea del protocolo del chat, o nada si no interesa. */
export function parseLine(line: string): ChatLine | undefined {
  if (line.startsWith('PING')) return { type: 'ping', text: line.slice(5) };
  const parts = /^(?::(\S+) )?(\S+)(?: #(\S+))?(?: :(.*))?$/.exec(line);
  const [, , command, channel, text = ''] = parts ?? [];
  if (command === 'RECONNECT') return { type: 'reconnect' };
  if (!channel) return undefined;
  if (command === 'PRIVMSG') {
    // «/me» llega envuelto en marcas de control.
     
    return { type: 'message', channel, text: text.replace(/^\u0001ACTION |\u0001$/g, '') };
  }
  return command === 'JOIN' ? { type: 'joined', channel } : undefined;
}

export interface TwitchChat {
  join: (channel: string) => void;
  leave: (channel: string) => void;
  close: () => void;
}

export function connectChat(handlers: {
  onMessage: (channel: string, text: string) => void;
  onStatus: (status: ChatStatus) => void;
}): TwitchChat {
  const channels = new Set<string>();
  let socket: WebSocket | undefined;
  let closed = false;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const send = (line: string) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(line);
  };

  const open = () => {
    handlers.onStatus('connecting');
    const own = (socket = new WebSocket(ADDRESS));
    own.onopen = () => {
      send(`NICK justinfan${Math.floor(10_000 + Math.random() * 80_000)}`);
      for (const channel of channels) send(`JOIN #${channel}`);
    };
    own.onmessage = ({ data }) => {
      for (const raw of String(data).split('\r\n')) {
        const line = parseLine(raw);
        if (line?.type === 'ping') send(`PONG ${line.text}`);
        else if (line?.type === 'message') handlers.onMessage(line.channel, line.text);
        else if (line?.type === 'reconnect') own.close();
        else if (line?.type === 'joined') {
          failures = 0;
          handlers.onStatus('listening');
        }
      }
    };
    own.onclose = () => {
      if (closed || socket !== own) return;
      handlers.onStatus('offline');
      retry = setTimeout(open, Math.min(LONGEST_WAIT, 1000 * 2 ** failures++));
    };
  };

  return {
    join(channel) {
      channels.add(channel);
      if (!socket) open();
      else send(`JOIN #${channel}`);
    },
    leave(channel) {
      channels.delete(channel);
      send(`PART #${channel}`);
    },
    close() {
      closed = true;
      clearTimeout(retry);
      socket?.close();
    },
  };
}
