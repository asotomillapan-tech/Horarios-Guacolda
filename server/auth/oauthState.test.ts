import test from "node:test";
import assert from "node:assert/strict";
import { createSignedOAuthState, verifySignedOAuthState } from "./oauthState.ts";

test("createSignedOAuthState and verifySignedOAuthState accept valid unexpired state", async () => {
  const secret = "test-guacolda-oauth-secret";
  const now = 1_700_000_000_000;
  const state = await createSignedOAuthState(secret, now, 60_000);

  assert.equal(await verifySignedOAuthState(state, secret, now + 30_000), true);
});

test("verifySignedOAuthState rejects expired state", async () => {
  const secret = "test-guacolda-oauth-secret";
  const now = 1_700_000_000_000;
  const state = await createSignedOAuthState(secret, now, 10_000);

  assert.equal(await verifySignedOAuthState(state, secret, now + 10_001), false);
});

test("verifySignedOAuthState rejects tampered signature or wrong secret", async () => {
  const secret = "test-guacolda-oauth-secret";
  const now = 1_700_000_000_000;
  const state = await createSignedOAuthState(secret, now, 60_000);
  const parts = state.split(".");
  const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -1)}X`;

  assert.equal(await verifySignedOAuthState(tampered, secret, now + 1_000), false);
  assert.equal(await verifySignedOAuthState(state, "different-secret", now + 1_000), false);
  assert.equal(await verifySignedOAuthState("malformed.state", secret, now + 1_000), false);
});
