import { EventEmitter } from 'node:events';

export function encodeMessage(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  return Buffer.concat([header, body]);
}

/** Incremental decoder for Chrome's framing: 4-byte little-endian length + UTF-8 JSON. */
export function createDecoder(onMessage, onError = () => {}) {
  let buffer = Buffer.alloc(0);
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const length = buffer.readUInt32LE(0);
      if (buffer.length < 4 + length) break;
      const body = buffer.subarray(4, 4 + length);
      buffer = buffer.subarray(4 + length);
      try {
        onMessage(JSON.parse(body.toString('utf8')));
      } catch (err) {
        onError(err);
      }
    }
  };
}

/** Emits 'message' and 'end'; call .send(msg) to reply to the extension. */
export function createNativeChannel(input = process.stdin, output = process.stdout) {
  const channel = new EventEmitter();
  input.on('data', createDecoder((msg) => channel.emit('message', msg), (err) => channel.emit('error', err)));
  input.on('end', () => channel.emit('end'));
  input.on('close', () => channel.emit('end'));
  channel.send = (message) => output.write(encodeMessage(message));
  return channel;
}
