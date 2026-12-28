/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PageTone, UserSettings } from "../types";

// An accent colour. `accentOnLight` is a deeper shade of the same hue for the light
// page, where the normal one would be too faint to read.
export interface AccentTheme {
  id: string;
  name: string;
  accent: string;
  accentOnLight: string;
  spotlight: string; // soft glow behind the clock
}

export const THEMES: AccentTheme[] = [
  {
    id: "emerald",
    name: "Emerald Cyber",
    accent: "#34d399",
    accentOnLight: "#047857",
    spotlight: "rgba(6, 78, 59, 0.15)",
  },
  {
    id: "cyan",
    name: "Cyan Hologram",
    accent: "#22d3ee",
    accentOnLight: "#0e7490",
    spotlight: "rgba(6, 182, 212, 0.08)",
  },
  {
    id: "amber",
    name: "Retro Amber",
    accent: "#fbbf24",
    accentOnLight: "#b45309",
    spotlight: "rgba(146, 64, 14, 0.15)",
  },
  {
    id: "purple",
    name: "Quantum Purple",
    accent: "#c084fc",
    accentOnLight: "#7e22ce",
    spotlight: "rgba(107, 33, 168, 0.15)",
  },
  {
    id: "rose",
    name: "Rose Matrix",
    accent: "#fb7185",
    accentOnLight: "#be123c",
    spotlight: "rgba(159, 18, 57, 0.15)",
  },
  {
    id: "copper",
    name: "Forged Copper",
    accent: "#ec9a68",
    accentOnLight: "#9a4a1c",
    spotlight: "rgba(154, 72, 30, 0.16)",
  },
  {
    id: "chalk",
    name: "Drafting Chalk",
    accent: "#cfe3fb",
    accentOnLight: "#334155",
    spotlight: "rgba(96, 150, 220, 0.1)",
  },
];

// The page background. Its CSS (page, greys and glass) is keyed on `data-tone` in
// index.css; this holds what the canvas and the settings panel need to know.
export interface Tone {
  id: PageTone;
  name: string;
  light: boolean;
  page: string; // same value as --page-bg in index.css
}

export const TONES: Tone[] = [
  { id: "black", name: "Black", light: false, page: "#050506" },
  { id: "navy", name: "Navy", light: false, page: "#0a2342" },
  { id: "charcoal", name: "Charcoal", light: false, page: "#151312" },
  { id: "light", name: "Light", light: true, page: "#e6edf3" },
];

export const getTone = (id: PageTone): Tone =>
  TONES.find((t) => t.id === id) ?? TONES[0];

export const getTheme = (id: string): AccentTheme =>
  THEMES.find((t) => t.id === id) ?? THEMES[0];

// "#22d3ee" -> "34, 211, 238", for use inside rgba()
export const hexToRgb = (hex: string): string =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");

// The accent to draw with: the chosen colour, in the shade that suits the page.
export function resolveAccent(
  settings: Pick<UserSettings, "themeId" | "pageTone">,
): { hex: string; rgb: string } {
  const theme = getTheme(settings.themeId);
  const hex = getTone(settings.pageTone).light
    ? theme.accentOnLight
    : theme.accent;
  return { hex, rgb: hexToRgb(hex) };
}
