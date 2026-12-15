// Production with no Stripe key sells nothing: the 4242 test terminal must
// never hand out Charters on a live server. And "Charter for all" reads off
// the age's opening.

import { afterEach, describe, expect, it, vi } from "vitest";
import { paymentMode } from "./premium";
import { charterForAll, type Age } from "./ages";

afterEach(() => vi.unstubAllEnvs());

describe("paymentMode", () => {
  it("is off in production without a Stripe key", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(paymentMode()).toBe("off");
  });

  it("is the test terminal outside production without a key", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(paymentMode()).toBe("emulator");
  });

  it("is Stripe whenever a key is set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
    expect(paymentMode()).toBe("stripe");
  });
});

describe("charterForAll", () => {
  const age = (opening: Age["opening"]) => ({ opening }) as Age;
  it("is off unless the age says so", () => {
    expect(charterForAll(undefined)).toBe(false);
    expect(charterForAll(age({}))).toBe(false);
    expect(charterForAll(age({ charterForAll: true }))).toBe(true);
  });
});
