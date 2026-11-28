import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_SALT_BYTES = 16;
const SCRYPT_COST = 16_384; // N = 2^14
const SCRYPT_BLOCK_SIZE = 8; // r
const SCRYPT_PARALLELIZATION = 1; // p
const SCRYPT_MAXMEM = 32 * 1024 * 1024;
const HASH_PREFIX = "scrypt";

// Precomputed dummy scrypt hash used when a user lookup misses so login timing
// remains comparable across existing and non-existing accounts.
const DUMMY_PASSWORD_HASH =
  "scrypt$16384$8$1$000102030405060708090a0b0c0d0e0f$" + "00".repeat(SCRYPT_KEY_LENGTH);

function deriveScryptKey(
  password: string,
  salt: Buffer,
  cost: number,
  blockSize: number,
  parallelization: number,
  keyLength: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      keyLength,
      {
        N: cost,
        r: blockSize,
        p: parallelization,
        maxmem: SCRYPT_MAXMEM,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

function isValidPositiveInt(raw: string): boolean {
  return /^[1-9]\d*$/.test(raw);
}

function isHexString(raw: string): boolean {
  return raw.length > 0 && raw.length % 2 === 0 && /^[0-9a-f]+$/i.test(raw);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SCRYPT_SALT_BYTES);
  const derivedKey = await deriveScryptKey(
    password,
    salt,
    SCRYPT_COST,
    SCRYPT_BLOCK_SIZE,
    SCRYPT_PARALLELIZATION,
    SCRYPT_KEY_LENGTH
  );

  return [
    HASH_PREFIX,
    SCRYPT_COST,
    SCRYPT_BLOCK_SIZE,
    SCRYPT_PARALLELIZATION,
    salt.toString("hex"),
    derivedKey.toString("hex"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6) {
    return false;
  }

  const [algorithm, costStr, blockSizeStr, parallelStr, saltHex, keyHex] = parts;
  if (
    algorithm !== HASH_PREFIX ||
    !costStr ||
    !blockSizeStr ||
    !parallelStr ||
    !saltHex ||
    !keyHex ||
    !isValidPositiveInt(costStr) ||
    !isValidPositiveInt(blockSizeStr) ||
    !isValidPositiveInt(parallelStr) ||
    !isHexString(saltHex) ||
    !isHexString(keyHex)
  ) {
    return false;
  }

  const cost = Number(costStr);
  const blockSize = Number(blockSizeStr);
  const parallelization = Number(parallelStr);

  const salt = Buffer.from(saltHex, "hex");
  const expectedKey = Buffer.from(keyHex, "hex");
  if (expectedKey.length === 0 || salt.length === 0) {
    return false;
  }

  try {
    const derivedKey = await deriveScryptKey(
      password,
      salt,
      cost,
      blockSize,
      parallelization,
      expectedKey.length
    );

    if (derivedKey.length !== expectedKey.length) {
      return false;
    }

    return timingSafeEqual(derivedKey, expectedKey);
  } catch {
    return false;
  }
}

export async function verifyPasswordConstantTime(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash) {
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    return false;
  }

  return verifyPassword(password, storedHash);
}
