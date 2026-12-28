/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PageTone, PinnedSite, UserSettings } from "../types";
import { DEFAULT_AI_PORTAL_IDS } from "./aiPortals";
import { TONES } from "./looks";

export const DEFAULT_SETTINGS: UserSettings = {
  userName: "Operator",
  pageTone: "black",
  roundedCorners: true,
  themeId: "cyan",
  timeFormat24h: true,
  showSeconds: true,
  searchEngineId: "duckduckgo",
  showHexClock: true,
  activeBackground: "orbit",
  clockStyle: "cyber",
  aiPortalIds: DEFAULT_AI_PORTAL_IDS,
  showWorkProgress: false,
  workStart: "09:00",
  workEnd: "17:00",
};

const TONE_IDS = TONES.map((t) => t.id);
// 2.0.0 stored a "scene" instead; its page colour carries over, and Blueprint was the
// one with square corners.
const SCENE_TONES: Record<string, PageTone> = {
  netgrid: "black",
  blueprint: "navy",
  ember: "charcoal",
  arctic: "light",
};
export const BACKGROUNDS = [
  "orbit",
  "topography",
  "grid",
  "starfield",
] as const;
export const CLOCK_STYLES = [
  "cyber",
  "minimal",
  "analog",
  "flip",
  "outline",
] as const;

// Normalizes an "H:MM" / "HH:MM" string to zero-padded "HH:MM", or returns the
// fallback when it isn't a real time of day.
function toTimeOfDay(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return fallback;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return fallback;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

// Rebuilds a full, well-typed settings object from data that can't be trusted to
// have the current shape — localStorage written by an older version, a value synced
// from another device, or a pasted/imported backup. Anything missing or of the wrong
// type falls back to its default, so the UI never renders from a malformed field.
export function sanitizeSettings(raw: unknown): UserSettings {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const defaults = DEFAULT_SETTINGS;

  const str = (value: unknown, fallback: string) =>
    typeof value === "string" ? value : fallback;
  const bool = (value: unknown, fallback: boolean) =>
    typeof value === "boolean" ? value : fallback;
  const oneOf = <T extends string>(
    value: unknown,
    allowed: readonly T[],
    fallback: T,
  ): T => (allowed.includes(value as T) ? (value as T) : fallback);

  return {
    userName: str(src.userName, defaults.userName),
    pageTone: oneOf(
      src.pageTone,
      TONE_IDS,
      SCENE_TONES[str(src.sceneId, "")] ?? defaults.pageTone,
    ),
    themeId: str(src.themeId, defaults.themeId),
    activeBackground: oneOf(
      src.activeBackground,
      BACKGROUNDS,
      defaults.activeBackground,
    ),
    clockStyle: oneOf(src.clockStyle, CLOCK_STYLES, defaults.clockStyle),
    roundedCorners: bool(src.roundedCorners, src.sceneId !== "blueprint"),
    timeFormat24h: bool(src.timeFormat24h, defaults.timeFormat24h),
    showSeconds: bool(src.showSeconds, defaults.showSeconds),
    searchEngineId: str(src.searchEngineId, defaults.searchEngineId),
    showHexClock: bool(src.showHexClock, defaults.showHexClock),
    aiPortalIds: Array.isArray(src.aiPortalIds)
      ? [
          ...new Set(
            src.aiPortalIds.filter(
              (id): id is string => typeof id === "string",
            ),
          ),
        ]
      : defaults.aiPortalIds,
    showWorkProgress: bool(src.showWorkProgress, false),
    workStart: toTimeOfDay(src.workStart, "09:00"),
    workEnd: toTimeOfDay(src.workEnd, "17:00"),
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

// Structural validation for a single pinned site from an untrusted source — guards
// against e.g. an array of plain strings, and against non-web link targets.
export function isValidPinnedSite(value: unknown): value is PinnedSite {
  if (!value || typeof value !== "object") return false;
  const site = value as Record<string, unknown>;
  return (
    typeof site.id === "string" &&
    typeof site.title === "string" &&
    typeof site.url === "string" &&
    isHttpUrl(site.url) &&
    (site.iconType === "initials" ||
      site.iconType === "icon" ||
      site.iconType === "custom") &&
    typeof site.iconValue === "string" &&
    (site.position === undefined ||
      (typeof site.position === "number" && Number.isInteger(site.position)))
  );
}

// Gives every site without a grid slot the first free one.
export function assignPositions(sites: PinnedSite[]): PinnedSite[] {
  if (sites.every((s) => s.position !== undefined)) return sites;
  const taken = new Set(sites.map((s) => s.position));
  let next = 0;
  return sites.map((site) => {
    if (site.position !== undefined) return site;
    while (taken.has(next)) next++;
    taken.add(next);
    return { ...site, position: next };
  });
}

// Keeps only the well-formed entries of a stored/synced site list, rebuilt from the
// known fields so ones retired in older versions (visit counts, category tags) are
// dropped instead of being carried around and synced forever.
export function sanitizePinnedSites(raw: unknown[]): PinnedSite[] {
  const sites = raw.filter(isValidPinnedSite).map((site) => {
    const clean: PinnedSite = {
      id: site.id,
      title: site.title,
      url: site.url,
      iconType: site.iconType,
      iconValue: site.iconValue,
    };
    if (site.position !== undefined) clean.position = site.position;
    return clean;
  });
  return assignPositions(sites);
}
