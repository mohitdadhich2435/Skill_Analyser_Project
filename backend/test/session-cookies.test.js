import test from "node:test";
import assert from "node:assert/strict";
import { setAuthCookies } from "../lib/session.js";

test("access and refresh JWTs use separate HttpOnly cookies", () => {
  const cookies = [];
  setAuthCookies(
    { append: (_header, cookie) => cookies.push(cookie) },
    { accessToken: "access-jwt", refreshToken: "refresh-jwt", csrfToken: "csrf-token" },
  );

  assert.equal(cookies.length, 3);
  assert.match(cookies[0], /^skillgap_access=access-jwt; HttpOnly; Path=\/; SameSite=Strict;/);
  assert.match(cookies[1], /^skillgap_refresh=refresh-jwt; HttpOnly; Path=\/api\/auth; SameSite=Strict;/);
  assert.match(cookies[2], /^skillgap_csrf=csrf-token; Path=\/; SameSite=Strict;/);
});
