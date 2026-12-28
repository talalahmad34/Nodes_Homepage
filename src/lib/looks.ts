/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SceneId, SceneLook, UserSettings } from "../types";

// An accent colour. `accentOnLight` is a deeper shade of the same hue for scenes with a
// pale page, where the normal one would be too faint to read.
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

// A scene restyles the whole page: page colour, greys, glass, corners and clock font.
// All of that is CSS, keyed on `data-scene` in index.css; this holds what the canvas
// and the settings panel need to know.
export interface Scene {
  id: SceneId;
  name: string;
  light: boolean;
  page: string; // same value as --page-bg in index.css
  // Accent, backdrop and clock used the first time the scene is picked
  look: SceneLook;
}

export const SCENES: Scene[] = [
  {
    id: "netgrid",
    name: "Netgrid",
    light: false,
    page: "#050506",
    look: { themeId: "cyan", activeBackground: "orbit", clockStyle: "cyber" },
  },
  {
    id: "blueprint",
    name: "Blueprint",
    light: false,
    page: "#0a2342",
    look: { themeId: "chalk", activeBackground: "grid", clockStyle: "outline" },
  },
  {
    id: "ember",
    name: "Ember",
    light: false,
    page: "#15100d",
    look: {
      themeId: "copper",
      activeBackground: "topography",
      clockStyle: "flip",
    },
  },
  {
    id: "arctic",
    name: "Arctic",
    light: true,
    page: "#e6edf3",
    look: {
      themeId: "cyan",
      activeBackground: "topography",
      clockStyle: "minimal",
    },
  },
];

export const getScene = (id: SceneId): Scene =>
  SCENES.find((s) => s.id === id) ?? SCENES[0];

// "#22d3ee" -> "34, 211, 238", for use inside rgba()
export const hexToRgb = (hex: string): string =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");

// The accent to draw with: the chosen colour, in the shade that suits the scene.
export function resolveAccent(
  settings: Pick<UserSettings, "themeId" | "sceneId">,
): { hex: string; rgb: string } {
  const theme = THEMES.find((t) => t.id === settings.themeId) ?? THEMES[0];
  const hex = getScene(settings.sceneId).light
    ? theme.accentOnLight
    : theme.accent;
  return { hex, rgb: hexToRgb(hex) };
}

// Switches scene. The accent, backdrop and clock in use are remembered for the scene
// being left, so coming back to it finds everything as it was.
export function switchScene(prev: UserSettings, id: SceneId): UserSettings {
  if (id === prev.sceneId) return prev;
  const { themeId, activeBackground, clockStyle } = prev;
  const sceneLooks = {
    ...prev.sceneLooks,
    [prev.sceneId]: { themeId, activeBackground, clockStyle },
  };
  return {
    ...prev,
    ...(sceneLooks[id] ?? getScene(id).look),
    sceneId: id,
    sceneLooks,
  };
}
