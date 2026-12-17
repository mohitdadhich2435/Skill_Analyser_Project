import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, isValidPassword, verifyPassword } from "../lib/password.js";

test("password policy enforces at least 12 characters and bcrypt's byte limit", () => {
  assert.equal(isValidPassword("short"), false);
  assert.equal(isValidPassword("long-enough-password"), true);
  assert.equal(isValidPassword("a".repeat(73)), false);
  assert.equal(isValidPassword("é".repeat(37)), false);
});

test("password hashes verify only the original password", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("incorrect horse battery staple", hash), false);
  assert.equal(await verifyPassword("anything", "not-a-valid-hash"), false);
});
