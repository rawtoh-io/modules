import { expect, test } from "bun:test";
import { cronBody } from "./validation";

test("cronBody: valid with default timezone, rejects bad schedule and bad timezone", () => {
  const ok = cronBody.safeParse({ name: "twitch", schedule: "0 0 * * *" });
  expect(ok.success).toBe(true);
  expect(ok.data?.timezone).toBe("UTC");

  expect(cronBody.safeParse({ name: "a", schedule: "nope" }).success).toBe(false);
  expect(cronBody.safeParse({ name: "a", schedule: "0 0 * * *", timezone: "Mars/Olympus" }).success).toBe(false);
  expect(cronBody.safeParse({ name: " ", schedule: "0 0 * * *" }).success).toBe(false);
});
