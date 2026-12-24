import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildTeamsChatUrl } from "./teams";

describe("Teams message link helpers", () => {
  it("builds a Teams deep link from an email/UPN with optional message", () => {
    const url = buildTeamsChatUrl(
      "sarah@acme.internal",
      "Quick reminder on task: Ship SSO"
    );
    assert.ok(url);
    const parsed = new URL(url);
    assert.equal(parsed.hostname, "teams.microsoft.com");
    assert.equal(parsed.pathname, "/l/chat/0/0");
    assert.equal(parsed.searchParams.get("users"), "sarah@acme.internal");
    assert.equal(
      parsed.searchParams.get("message"),
      "Quick reminder on task: Ship SSO"
    );
  });

  it("preserves full Teams URLs and appends reminder message when absent", () => {
    const url = buildTeamsChatUrl(
      "https://teams.microsoft.com/l/chat/0/0?users=marcus@acme.internal",
      "Following up on decision: Adopt WorkOS"
    );
    assert.ok(url);
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get("users"), "marcus@acme.internal");
    assert.equal(
      parsed.searchParams.get("message"),
      "Following up on decision: Adopt WorkOS"
    );
  });

  it("returns null for empty input", () => {
    assert.equal(buildTeamsChatUrl(""), null);
    assert.equal(buildTeamsChatUrl("   "), null);
    assert.equal(buildTeamsChatUrl(undefined), null);
  });
});
