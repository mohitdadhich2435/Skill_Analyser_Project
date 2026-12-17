import bcrypt from "bcryptjs";

const BCRYPT_ROUNDS = 12;

export function isValidPassword(password) {
  return (
    typeof password === "string" &&
    Array.from(password).length >= 12 &&
    Buffer.byteLength(password, "utf8") <= 72
  );
}

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password, encodedHash) {
  if (
    typeof password !== "string" ||
    typeof encodedHash !== "string" ||
    !/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(encodedHash)
  ) {
    return Promise.resolve(false);
  }
  return bcrypt.compare(password, encodedHash);
}
