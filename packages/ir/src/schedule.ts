export type ScheduleTiming = "cron" | "interval";
export type ScheduleMissedRunsPolicy = "skip" | "latest" | "all";
export type ScheduleOverlapPolicy = "skip" | "queue";

export interface ScheduleTimingDefinition {
  timing: ScheduleTiming;
  expression: string;
  timezone?: string;
}

export type DurationUnit =
  | "milliseconds"
  | "seconds"
  | "minutes"
  | "hours"
  | "days";

const durationMultipliers: Record<DurationUnit, number> = {
  milliseconds: 1,
  seconds: 1_000,
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
};

const durationSuffixes: Record<DurationUnit, string> = {
  milliseconds: "ms",
  seconds: "s",
  minutes: "m",
  hours: "h",
  days: "d",
};

export function durationMilliseconds(value: number, unit: DurationUnit): number {
  const duration = value * durationMultipliers[unit];
  if (!Number.isSafeInteger(value) || value <= 0 || !Number.isSafeInteger(duration)) {
    throw new Error("Duration must be a positive safe integer");
  }
  return duration;
}

export function durationExpression(value: number, unit: DurationUnit): string {
  durationMilliseconds(value, unit);
  return `${value}${durationSuffixes[unit]}`;
}

export function parseDurationExpression(expression: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(expression);
  if (!match) throw new Error(`Invalid interval expression: ${expression}`);
  const unit = ({
    ms: "milliseconds",
    s: "seconds",
    m: "minutes",
    h: "hours",
    d: "days",
  } as const)[match[2] as "ms" | "s" | "m" | "h" | "d"];
  return durationMilliseconds(Number(match[1]), unit);
}

interface ParsedCronField {
  values: ReadonlySet<number>;
  wildcard: boolean;
}

export interface ParsedCronExpression {
  minute: ParsedCronField;
  hour: ParsedCronField;
  dayOfMonth: ParsedCronField;
  month: ParsedCronField;
  dayOfWeek: ParsedCronField;
}

function parseCronField(
  source: string,
  minimum: number,
  maximum: number,
  normalize: (value: number) => number = (value) => value,
): ParsedCronField {
  const values = new Set<number>();
  for (const part of source.split(",")) {
    const pieces = part.split("/");
    if (pieces.length > 2) throw new Error(`Invalid cron field: ${source}`);
    const rangeSource = pieces[0];
    const step = pieces[1] === undefined ? 1 : Number(pieces[1]);
    if (!rangeSource || !Number.isSafeInteger(step) || step <= 0) {
      throw new Error(`Invalid cron field: ${source}`);
    }
    const bounds = rangeSource === "*"
      ? [minimum, maximum]
      : rangeSource.includes("-")
        ? rangeSource.split("-").map(Number)
        : [Number(rangeSource), Number(rangeSource)];
    const start = bounds[0];
    const end = bounds[1];
    if (
      bounds.length !== 2 || start === undefined || end === undefined ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < minimum || end > maximum || start > end
    ) throw new Error(`Invalid cron field: ${source}`);
    for (let value = start; value <= end; value += step) values.add(normalize(value));
  }
  return { values, wildcard: source.startsWith("*") };
}

export function parseCronExpression(expression: string): ParsedCronExpression {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error(`Invalid five-field cron expression: ${expression}`);
  return {
    minute: parseCronField(fields[0]!, 0, 59),
    hour: parseCronField(fields[1]!, 0, 23),
    dayOfMonth: parseCronField(fields[2]!, 1, 31),
    month: parseCronField(fields[3]!, 1, 12),
    dayOfWeek: parseCronField(fields[4]!, 0, 7, (value) => value === 7 ? 0 : value),
  };
}

export function validateTimeZone(timezone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(0);
  } catch {
    throw new Error(`Invalid IANA time zone: ${timezone}`);
  }
  return timezone;
}

function zonedParts(date: Date, timezone: string): {
  minute: number;
  hour: number;
  dayOfMonth: number;
  month: number;
  dayOfWeek: number;
} {
  if (timezone === "UTC") return {
    minute: date.getUTCMinutes(),
    hour: date.getUTCHours(),
    dayOfMonth: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    dayOfWeek: date.getUTCDay(),
  };
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
      timeZone: timezone,
      weekday: "short",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  const weekdays: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    minute: Number(values.minute),
    hour: Number(values.hour),
    dayOfMonth: Number(values.day),
    month: Number(values.month),
    dayOfWeek: weekdays[values.weekday!]!,
  };
}

function cronMatches(expression: ParsedCronExpression, date: Date, timezone: string): boolean {
  const parts = zonedParts(date, timezone);
  const matchesDayOfMonth = expression.dayOfMonth.values.has(parts.dayOfMonth);
  const matchesDayOfWeek = expression.dayOfWeek.values.has(parts.dayOfWeek);
  const matchesDay = expression.dayOfMonth.wildcard
    ? matchesDayOfWeek
    : expression.dayOfWeek.wildcard
      ? matchesDayOfMonth
      : matchesDayOfMonth || matchesDayOfWeek;
  return expression.minute.values.has(parts.minute) &&
    expression.hour.values.has(parts.hour) &&
    expression.month.values.has(parts.month) &&
    matchesDay;
}

export function validateScheduleTiming(definition: ScheduleTimingDefinition): void {
  const timezone = validateTimeZone(definition.timezone ?? "UTC");
  if (definition.timing === "interval") {
    parseDurationExpression(definition.expression);
  } else {
    parseCronExpression(definition.expression);
    void timezone;
  }
}

export function nextScheduleOccurrence(
  definition: ScheduleTimingDefinition,
  after: Date,
): Date {
  if (!Number.isFinite(after.getTime())) throw new Error("Schedule reference date is invalid");
  validateScheduleTiming(definition);
  if (definition.timing === "interval") {
    const result = BigInt(after.getTime()) + BigInt(parseDurationExpression(definition.expression));
    if (result < -8_640_000_000_000_000n || result > 8_640_000_000_000_000n) {
      throw new Error("Schedule occurrence exceeds the supported date range");
    }
    return new Date(Number(result));
  }
  const timezone = definition.timezone ?? "UTC";
  const cron = parseCronExpression(definition.expression);
  const candidate = new Date(after.getTime());
  candidate.setUTCSeconds(0, 0);
  candidate.setUTCMinutes(candidate.getUTCMinutes() + 1);
  const searchLimit = 366 * 24 * 60 * 8;
  for (let index = 0; index < searchLimit; index += 1) {
    if (cronMatches(cron, candidate, timezone)) return candidate;
    candidate.setUTCMinutes(candidate.getUTCMinutes() + 1);
  }
  throw new Error(`Cron expression has no occurrence within eight years: ${definition.expression}`);
}

export function latestScheduleOccurrence(
  definition: ScheduleTimingDefinition,
  first: Date,
  through: Date,
): Date {
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(through.getTime())) {
    throw new Error("Schedule occurrence range is invalid");
  }
  validateScheduleTiming(definition);
  if (first.getTime() > through.getTime()) return first;
  if (definition.timing === "interval") {
    const duration = BigInt(parseDurationExpression(definition.expression));
    const firstMilliseconds = BigInt(first.getTime());
    const throughMilliseconds = BigInt(through.getTime());
    const intervals = (throughMilliseconds - firstMilliseconds) / duration;
    return new Date(Number(firstMilliseconds + intervals * duration));
  }
  let latest = first;
  while (true) {
    const next = nextScheduleOccurrence(definition, latest);
    if (next.getTime() > through.getTime()) return latest;
    latest = next;
  }
}
