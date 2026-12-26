import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

export interface Mail {
  to: string;
  text: string;
}

/** Recibe los correos que envía el servicio de cuentas. No entrega nada a nadie. */
export async function startMailbox() {
  const mails: Mail[] = [];
  const server = createServer((socket) => {
    let pending = '';
    let to = '';
    let body: string[] | undefined;
    socket.on('error', () => socket.destroy());
    socket.write('220 pruebas\r\n');
    socket.on('data', (chunk) => {
      pending += chunk.toString('utf8');
      const lines = pending.split('\r\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (body) {
          if (line === '.') {
            mails.push({ to, text: decode(body.join('\n')) });
            body = undefined;
            socket.write('250 recibido\r\n');
          } else body.push(line);
          continue;
        }
        const command = line.slice(0, 4).toUpperCase();
        if (command === 'RCPT') to = /<([^>]+)>/.exec(line)?.[1] ?? '';
        if (command === 'DATA') {
          body = [];
          socket.write('354 adelante\r\n');
        } else if (command === 'QUIT') socket.end('221 adios\r\n');
        else socket.write('250 pruebas\r\n');
      }
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    port: (server.address() as AddressInfo).port,
    last: (to: string) => mails.findLast((mail) => mail.to === to),
    count: (to: string) => mails.filter((mail) => mail.to === to).length,
  };
}

/** Los enlaces llegan partidos y codificados (quoted-printable), y con `&` como entidad. */
const decode = (text: string) =>
  text
    .replace(/=\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replaceAll('&amp;', '&');
