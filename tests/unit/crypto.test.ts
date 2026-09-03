import { describe, it, expect } from 'vitest';
import { encrypt, decrypt, sign, verify } from '../../worker/lib/crypto';

const KEY = btoa('0123456789abcdef0123456789abcdef'); // 32 bytes base64

describe('token encryption (AES-256-GCM)', () => {
  it('roundtrips plaintext', async () => {
    const secret = 'ya29.super-secret-google-access-token';
    const enc = await encrypt(secret, KEY);
    expect(enc).not.toContain(secret);
    expect(await decrypt(enc, KEY)).toBe(secret);
  });
  it('produces unique ciphertexts (random IV)', async () => {
    const a = await encrypt('same', KEY);
    const b = await encrypt('same', KEY);
    expect(a).not.toBe(b);
  });
  it('fails with wrong key', async () => {
    const enc = await encrypt('secret', KEY);
    const wrongKey = btoa('ffffffffffffffffffffffffffffffff');
    await expect(decrypt(enc, wrongKey)).rejects.toThrow();
  });
});

describe('HMAC state signing (OAuth state)', () => {
  it('verifies a valid signature', async () => {
    const payload = JSON.stringify({ uid: 'u1', exp: Date.now() + 1000 });
    const sig = await sign(payload, KEY);
    expect(await verify(payload, sig, KEY)).toBe(true);
  });
  it('rejects tampered payload', async () => {
    const payload = JSON.stringify({ uid: 'u1', exp: Date.now() + 1000 });
    const sig = await sign(payload, KEY);
    expect(await verify(JSON.stringify({ uid: 'u2', exp: Date.now() + 1000 }), sig, KEY)).toBe(false);
  });
  it('rejects signature from another secret', async () => {
    const payload = 'hello';
    const sig = await sign(payload, KEY);
    expect(await verify(payload, sig, btoa('another-secret-another-secret-x!'))).toBe(false);
  });
});
