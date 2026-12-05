import { randomBytes, scrypt, timingSafeEqual } from "crypto";

const KEY_LENGTH = 64;
const HASH_PREFIX = "scrypt";

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export function isPasswordHash(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const [algorithm, salt, key, extra] = value.split("$");
  return (
    algorithm === HASH_PREFIX &&
    extra === undefined &&
    typeof salt === "string" &&
    /^[a-f0-9]{32}$/i.test(salt) &&
    typeof key === "string" &&
    /^[a-f0-9]{128}$/i.test(key)
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `${HASH_PREFIX}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!isPasswordHash(storedHash)) return false;
  const [, saltHex, keyHex] = storedHash.split("$");
  const expectedKey = Buffer.from(keyHex, "hex");
  const actualKey = await deriveKey(password, Buffer.from(saltHex, "hex"));
  return actualKey.length === expectedKey.length && timingSafeEqual(actualKey, expectedKey);
}
