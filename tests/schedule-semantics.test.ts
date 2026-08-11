import { describe, expect, it } from "vitest";
import {
  durationExpression,
  durationMilliseconds,
  latestScheduleOccurrence,
  nextScheduleOccurrence,
  parseCronExpression,
  parseDurationExpression,
  validateScheduleTiming,
  validateTimeZone,
} from "@slopmissle/ir";

describe("shared schedule semantics", () => {
  it("uses one duration model for grammar lowering and runtime timing", () => {
    expect(durationMilliseconds(2, "minutes")).toBe(120_000);
    expect(durationExpression(2, "minutes")).toBe("2m");
    expect(parseDurationExpression("2m")).toBe(120_000);
    expect(() => durationExpression(0, "seconds")).toThrow("positive");
    expect(() => parseDurationExpression("0s")).toThrow("positive");
    expect(() => durationMilliseconds(Number.MAX_SAFE_INTEGER, "days")).toThrow("safe integer");
    expect(() => durationMilliseconds(1.5, "milliseconds")).toThrow("safe integer");
    expect(() => parseDurationExpression("2 weeks")).toThrow("Invalid interval expression");
    expect([
      parseDurationExpression("2ms"), parseDurationExpression("2s"),
      parseDurationExpression("2m"), parseDurationExpression("2h"),
      parseDurationExpression("2d"),
    ]).toEqual([2, 2_000, 120_000, 7_200_000, 172_800_000]);
  });

  it("rejects invalid cron fields and resolves IANA timezone wall-clock time", () => {
    expect(() => parseCronExpression("60 * * * *")).toThrow("Invalid cron field");
    expect(() => parseCronExpression("0 24 * * *")).toThrow("Invalid cron field");
    expect(() => parseCronExpression("0 * 0 * *")).toThrow("Invalid cron field");
    expect(() => parseCronExpression("* * * *")).toThrow("five-field");
    for (const field of ["*/1/2", "/2", "*/0", "*/x", "1-2-3", "x", "3-1"]) {
      expect(() => parseCronExpression(`${field} * * * *`), field).toThrow("Invalid cron field");
    }
    expect([...parseCronExpression("0 0 * * 7").dayOfWeek.values]).toEqual([0]);
    expect(validateTimeZone("UTC")).toBe("UTC");
    expect(() => validateTimeZone("Mars/Olympus")).toThrow("Invalid IANA time zone");
    expect(() => validateScheduleTiming({ timing: "interval", expression: "bad" })).toThrow("Invalid interval");
    expect(() => validateScheduleTiming({ timing: "cron", expression: "bad", timezone: "UTC" })).toThrow("five-field");
    expect(nextScheduleOccurrence(
      { timing: "cron", expression: "0 9 * * *", timezone: "America/Sao_Paulo" },
      new Date("2026-08-05T11:59:00.000Z"),
    ).toISOString()).toBe("2026-08-05T12:00:00.000Z");
    expect(nextScheduleOccurrence(
      { timing: "cron", expression: "0 9 5 * *" },
      new Date("2026-08-04T09:00:00.000Z"),
    ).toISOString()).toBe("2026-08-05T09:00:00.000Z");
    expect(nextScheduleOccurrence(
      { timing: "cron", expression: "0 9 * * 3", timezone: "UTC" },
      new Date("2026-08-04T09:00:00.000Z"),
    ).toISOString()).toBe("2026-08-05T09:00:00.000Z");
    expect(nextScheduleOccurrence(
      { timing: "cron", expression: "0 9 1 * 3", timezone: "UTC" },
      new Date("2026-08-04T09:00:00.000Z"),
    ).toISOString()).toBe("2026-08-05T09:00:00.000Z");
    expect(() => nextScheduleOccurrence(
      { timing: "cron", expression: "0 0 31 2 *", timezone: "UTC" },
      new Date("2026-01-01T00:00:00.000Z"),
    )).toThrow("no occurrence within eight years");
    expect(() => nextScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "UTC" },
      new Date("invalid"),
    )).toThrow("reference date is invalid");
    expect(() => nextScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "UTC" },
      new Date(8_640_000_000_000_000 - 1_000),
    )).toThrow("supported date range");
    expect(nextScheduleOccurrence(
      { timing: "interval", expression: "1h" },
      new Date("2026-08-05T09:00:00.000Z"),
    ).toISOString()).toBe("2026-08-05T10:00:00.000Z");
  });

  it("coalesces missed occurrences to the latest scheduled instant", () => {
    expect(latestScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "UTC" },
      new Date("2026-08-05T09:00:00.000Z"),
      new Date("2026-08-05T12:45:00.000Z"),
    ).toISOString()).toBe("2026-08-05T12:00:00.000Z");
    const first = new Date("2026-08-05T12:00:00.000Z");
    expect(latestScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "UTC" },
      first,
      new Date("2026-08-05T11:00:00.000Z"),
    )).toBe(first);
    expect(() => latestScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "UTC" },
      new Date("invalid"),
      new Date("2026-08-05T11:00:00.000Z"),
    )).toThrow("occurrence range is invalid");
    expect(() => latestScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "UTC" },
      first,
      new Date("invalid"),
    )).toThrow("occurrence range is invalid");
    expect(() => latestScheduleOccurrence(
      { timing: "interval", expression: "bad", timezone: "UTC" },
      first,
      new Date("2026-08-05T11:00:00.000Z"),
    )).toThrow("Invalid interval expression");
    expect(() => latestScheduleOccurrence(
      { timing: "interval", expression: "1h", timezone: "Mars/Olympus" },
      first,
      new Date("2026-08-05T13:00:00.000Z"),
    )).toThrow("Invalid IANA time zone");
    expect(latestScheduleOccurrence(
      { timing: "interval", expression: "1ms", timezone: "UTC" },
      new Date(-8_640_000_000_000_000),
      new Date(8_639_999_999_999_999),
    ).getTime()).toBe(8_639_999_999_999_999);
    expect(latestScheduleOccurrence(
      { timing: "interval", expression: "3ms", timezone: "UTC" },
      new Date(-8_639_999_999_999_999),
      new Date(8_640_000_000_000_000),
    ).getTime()).toBeLessThanOrEqual(8_640_000_000_000_000);
    expect(latestScheduleOccurrence(
      { timing: "cron", expression: "0 * * * *", timezone: "UTC" },
      new Date("2026-08-05T09:00:00.000Z"),
      new Date("2026-08-05T12:45:00.000Z"),
    ).toISOString()).toBe("2026-08-05T12:00:00.000Z");
  });
});
