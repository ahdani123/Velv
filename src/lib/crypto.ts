const MASTER_ITERATIONS = 100000;
const FILE_ITERATIONS = 65536;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveKey(
  password: string,
  saltBytes: Uint8Array,
  iterations = MASTER_ITERATIONS
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function hashCheck(password: string, saltB64: string): Promise<string> {
  const salt = base64ToBytes(saltB64);
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: MASTER_ITERATIONS,
      hash: 'SHA-256',
    },
    base,
    256
  );
  return bytesToBase64(new Uint8Array(bits));
}

export async function encryptJsonWithMaster(obj: unknown, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const buf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(obj))
  );
  return JSON.stringify({
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(buf)),
  });
}

export async function decryptJsonWithMaster<T>(rawStr: string, key: CryptoKey): Promise<T> {
  const parsed = JSON.parse(rawStr) as { iv: string; data: string };
  const iv = base64ToBytes(parsed.iv);
  const data = base64ToBytes(parsed.data);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    data as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export async function tVaultCrypt(
  uint8: Uint8Array,
  password: string,
  encrypt: boolean
): Promise<Uint8Array> {
  const deriveFileKey = async (salt: Uint8Array) => {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations: FILE_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  };

  if (encrypt) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveFileKey(salt);
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, tagLength: 128 },
      key,
      uint8 as BufferSource
    );
    const out = new Uint8Array(35 + cipher.byteLength);
    out.set(new TextEncoder().encode('TVAULT1'), 0);
    out.set(salt, 7);
    out.set(iv, 23);
    out.set(new Uint8Array(cipher), 35);
    return out;
  }

  if (uint8.byteLength <= 35 || new TextDecoder().decode(uint8.subarray(0, 7)) !== 'TVAULT1') {
    return uint8;
  }
  if (!password) {
    throw new Error('Password Enkripsi File (TVAULT1) kosong');
  }
  const salt = uint8.subarray(7, 23);
  const iv = uint8.subarray(23, 35);
  const cipher = uint8.subarray(35);
  const key = await deriveFileKey(salt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 },
    key,
    cipher as BufferSource
  );
  return new Uint8Array(plain);
}

export function isTVaultEncrypted(uint8: Uint8Array): boolean {
  return uint8.byteLength > 35 && new TextDecoder().decode(uint8.subarray(0, 7)) === 'TVAULT1';
}
