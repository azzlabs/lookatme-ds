import { randomInt } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** Verifica fittizia per utenti inesistenti: stessi tempi di risposta di una verifica vera. */
export async function verifyDummy(password: string): Promise<false> {
  dummyHash ??= hash('lookatme-dummy-password');
  await verifyPassword(await dummyHash, password);
  return false;
}

// Senza caratteri ambigui (0/O, 1/l/I).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** Password temporanea leggibile, es. `kX7m-Pq3r-Zt9w`. */
export function generateTemporaryPassword(): string {
  const groups = Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  );
  return groups.join('-');
}
