import { expect, it } from "vitest";
import { backoff, quota } from "../../src/utils/quota";

it("classifies failures and respects both throttle formats", () => {
  expect(backoff(12, 1)).toBe(8000);
  expect(backoff(0, 0)).toBe(500);
  expect(quota(new Response(null, { status: 429 }), "", 0).until).toBe(60000);
  expect(quota(new Response(null, { status: 403 }), "secondary rate limit", 0).until).toBe(60000);
  expect(quota(new Response(), "RATE_LIMITED", 0).until).toBe(60000);
  expect(quota(new Response(null, { status: 429, headers: { "retry-after": "120" } }), "", 0).until).toBe(120000);
  expect(quota(new Response(null, { status: 400 })).reason).toBe("permanent");
  expect(quota(new Response(null, { status: 405 })).reason).toBe("unsupported");
});
