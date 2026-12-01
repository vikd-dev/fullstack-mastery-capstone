import { createServer, type Server, type Socket } from 'node:net';
import type { PGlite } from '@electric-sql/pglite';

// A tiny PostgreSQL wire-protocol server in front of ONE PGlite instance.
// Why not @electric-sql/pglite-socket? Its multiplexer queues single protocol
// messages. Two pg clients that send Parse/Bind/Execute at the same time then mix
// their unnamed statements ("portal does not exist"). We tested it.
//
// The fix: PGlite has ONE session, so give it to ONE client at a time.
// - A client's messages are buffered until Sync ('S') or Query ('Q'): one "batch".
// - A batch runs while holding a lock.
// - If the batch leaves a transaction open (ReadyForQuery status 'T' or 'E'),
//   the client keeps the lock until its transaction ends.
// Dev and test tool only. Real PostgreSQL has real sessions and needs none of this.

const SSL_REQUEST = 80877103;
const GSSENC_REQUEST = 80877104;
const CANCEL_REQUEST = 80877102;
const PROTOCOL_3 = 196608;

class SessionLock {
  private owner: number | null = null;
  private waiters: (() => void)[] = [];

  async acquire(id: number): Promise<void> {
    while (this.owner !== null && this.owner !== id) {
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
    this.owner = id;
  }

  release(id: number): void {
    if (this.owner !== id) return;
    this.owner = null;
    const waiting = this.waiters;
    this.waiters = [];
    for (const wake of waiting) wake();
  }

  isOwner(id: number): boolean {
    return this.owner === id;
  }
}

export interface PgServer {
  port: number;
  stop(): Promise<void>;
}

export async function startPgServer(
  db: PGlite,
  opts: { port: number; host?: string },
): Promise<PgServer> {
  await db.waitReady;
  const lock = new SessionLock();
  const sockets = new Set<Socket>();
  let nextId = 1;

  async function runBatch(id: number, socket: Socket, messages: Uint8Array[]): Promise<void> {
    await lock.acquire(id);
    let last = 0;
    try {
      await db.runExclusive(async () => {
        for (const m of messages) {
          await db.execProtocolRawStream(m, {
            onRawData: (chunk) => {
              if (chunk.length > 0) {
                last = chunk[chunk.length - 1]!;
                if (socket.writable) socket.write(chunk);
              }
            },
          });
        }
      });
    } finally {
      // The batch ends with ReadyForQuery: 'Z', len, status. 'I' = idle, 'T'/'E' = in a transaction.
      if (last !== 0x54 && last !== 0x45) lock.release(id);
    }
  }

  async function onClose(id: number): Promise<void> {
    if (lock.isOwner(id)) {
      // The client left in the middle of a transaction. Undo it and free the session.
      // No runExclusive here: db.exec takes PGlite's own lock, and we still hold ours.
      await db.exec('ROLLBACK').catch(() => undefined);
      lock.release(id);
    }
  }

  function handle(socket: Socket): void {
    const id = nextId++;
    sockets.add(socket);
    socket.setNoDelay(true);
    let buffer = Buffer.alloc(0);
    let started = false;
    let batch: Uint8Array[] = [];
    let chain = Promise.resolve();

    socket.on('data', (data) => {
      buffer = Buffer.concat([buffer, data]);
      for (;;) {
        if (!started) {
          if (buffer.length < 8) return;
          const len = buffer.readInt32BE(0);
          if (buffer.length < len) return;
          const code = buffer.readInt32BE(4);
          const msg = buffer.subarray(0, len);
          buffer = buffer.subarray(len);
          if (code === SSL_REQUEST || code === GSSENC_REQUEST) {
            socket.write('N'); // "no encryption", the client continues in plain text
            continue;
          }
          if (code === CANCEL_REQUEST) {
            socket.end();
            return;
          }
          if (code === PROTOCOL_3) {
            started = true;
            const startup = new Uint8Array(msg);
            chain = chain.then(() => runBatch(id, socket, [startup]));
            continue;
          }
          socket.destroy();
          return;
        }
        if (buffer.length < 5) return;
        const total = 1 + buffer.readInt32BE(1);
        if (buffer.length < total) return;
        const type = String.fromCharCode(buffer[0]!);
        const msg = new Uint8Array(buffer.subarray(0, total));
        buffer = buffer.subarray(total);
        if (type === 'X') {
          socket.end();
          return;
        }
        batch.push(msg);
        if (type === 'S' || type === 'Q') {
          const toRun = batch;
          batch = [];
          chain = chain
            .then(() => runBatch(id, socket, toRun))
            .catch(() => {
              socket.destroy();
            });
        }
      }
    });
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      sockets.delete(socket);
      chain = chain.then(() => onClose(id));
    });
  }

  const server: Server = createServer(handle);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, opts.host ?? '127.0.0.1', () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : opts.port;

  return {
    port,
    stop: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
