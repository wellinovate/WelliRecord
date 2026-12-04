import test from "node:test";
import assert from "node:assert/strict";
import { releaseNinLink } from "../nin_admin.js";

const ID = "64b7f0c2a1b2c3d4e5f60718";
test("releasing a link clears it and writes an audit row naming the admin", async () => {
  const seen = [];
  const deps = { release: async (id) => { seen.push(["release", id]); return { hadLink: true }; }, audit: async (a) => { seen.push(["audit", a]); } };
  const r = await releaseNinLink({ accountId: ID, adminId: "adm1", deps });
  assert.deepEqual([r.ok, r.hadLink], [true, true]);
  assert.equal(seen[1][1].adminId, "adm1");
});

test("an unknown account id or missing profile is refused and nothing is audited", async () => {
  let audited = false;
  const deps = { release: async () => null, audit: async () => { audited = true; } };
  assert.equal((await releaseNinLink({ accountId: "nope", adminId: "a", deps })).status, 400);
  assert.equal((await releaseNinLink({ accountId: ID, adminId: "a", deps })).status, 404);
  assert.equal(audited, false);
});
