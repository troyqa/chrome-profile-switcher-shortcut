import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDecoder, encodeMessage } from '../host/lib/native-messaging.js';

test('round-trips messages split across arbitrary chunks', () => {
  const received = [];
  const decode = createDecoder((msg) => received.push(msg));
  const bytes = Buffer.concat([encodeMessage({ a: 1 }), encodeMessage({ text: 'привіт ✓' })]);
  for (let i = 0; i < bytes.length; i += 3) decode(bytes.subarray(i, i + 3));
  assert.deepEqual(received, [{ a: 1 }, { text: 'привіт ✓' }]);
});

test('reports invalid JSON without breaking the stream', () => {
  const received = [];
  const errors = [];
  const decode = createDecoder((msg) => received.push(msg), (err) => errors.push(err));
  const bad = Buffer.from('{oops');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(bad.length);
  decode(Buffer.concat([header, bad, encodeMessage({ ok: true })]));
  assert.equal(errors.length, 1);
  assert.deepEqual(received, [{ ok: true }]);
});
