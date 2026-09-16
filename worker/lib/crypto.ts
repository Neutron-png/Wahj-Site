// AES-256-GCM encryption lel OAuth tokens at rest, w HMAC signing lel
// stateless OAuth state parameters. El keys tegy men environment secrets.

const enc = new TextEncoder();

function getKeyMaterial(secretBase64: string): Promise<CryptoKey> {
  const raw = base64Decode(secretBase64).buffer as ArrayBuffer;
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export function base64Decode(s: string): Uint8Array {
  // by-qabel el standard w el base64url alphabets el etnein
  let std = s.replace(/-/g, '+').replace(/_/g, '/');
  while (std.length % 4) std += '=';
  const bin = atob(std);
  const buffer = new ArrayBuffer(bin.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(s: string): Uint8Array {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return base64Decode(s);
}

export async function encrypt(plaintext: string, secretBase64: string): Promise<string> {
  const key = await getKeyMaterial(secretBase64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return `${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(buf))}`;
}

export async function decrypt(payload: string, secretBase64: string): Promise<string> {
  const [ivPart, dataPart] = payload.split('.');
  if (!ivPart || !dataPart) throw new Error('invalid ciphertext');
  const key = await getKeyMaterial(secretBase64);
  const buf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64Decode(ivPart).buffer as ArrayBuffer },
    key,
    base64Decode(dataPart).buffer as ArrayBuffer,
  );
  return new TextDecoder().decode(buf);
}

// ------------------------------------------------------------------- HMAC ---
async function hmacKey(secretBase64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', base64Decode(secretBase64).buffer as ArrayBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function sign(data: string, secretBase64: string): Promise<string> {
  const key = await hmacKey(secretBase64);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return base64UrlEncode(new Uint8Array(sig));
}

export async function verify(data: string, signature: string, secretBase64: string): Promise<boolean> {
  const expected = await sign(data, secretBase64);
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
