/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the account deletion link (/account/delete, google play's web link): open to signed-out visitors,
// while the rest of /account stays behind the login. the real proxy and route lists
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const world = { token: null as { sub: string } | null };

stubModule("next-auth/jwt", { getToken: async () => world.token });
stubModule("@/data/account-state", { isWebLoginRevoked: async () => false });

const { proxy } = require("@/proxy");

// where the proxy sends a path: the redirect's pathname, or null when the page answers
const redirectOf = async (path: string) => {
  const res = await proxy(new NextRequest(`https://shwerni.test${path}`) as any);
  const location = res.headers.get("location");
  return location ? new URL(location).pathname : null;
};

beforeEach(() => {
  world.token = null;
});

test("signed out: /account/delete opens, the other account pages ask for the login", async () => {
  assert.equal(await redirectOf("/account/delete"), null);
  assert.equal(await redirectOf("/account"), "/login");
  assert.equal(await redirectOf("/account/anything"), "/login");
  assert.equal(await redirectOf("/account/delete/anything"), "/login");
});

test("signed in: /account/delete and /account both open", async () => {
  world.token = { sub: "user-1" };
  assert.equal(await redirectOf("/account/delete"), null);
  assert.equal(await redirectOf("/account"), null);
});
