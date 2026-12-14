import { formatInTimeZone } from "date-fns-tz";

export function getReleaseUrgency(notes: string): boolean {
  const flags = notes.split(/\r?\n/).filter((line) => /^MizanTV urgency:/i.test(line));
  return flags.length === 1 && flags[0] === "MizanTV urgency: urgent";
}

export function canStartUpdate({
  now, timezone, installedBuild, release, approvedBuild, lastNightlyCheckDate,
}: {
  now: Date;
  timezone: string;
  installedBuild: number;
  release: { buildNumber: number; urgent: boolean };
  approvedBuild?: number;
  lastNightlyCheckDate?: string;
}): boolean {
  if (!Number.isSafeInteger(installedBuild) || installedBuild < 1 ||
      !Number.isSafeInteger(release.buildNumber) || release.buildNumber <= installedBuild) return false;

  if (approvedBuild === release.buildNumber) return true;
  if (!release.urgent) return false;

  try {
    const day = formatInTimeZone(now, timezone, "yyyy-MM-dd");
    return day !== lastNightlyCheckDate && formatInTimeZone(now, timezone, "HH") === "00";
  } catch {
    return false;
  }
}
