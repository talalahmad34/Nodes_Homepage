/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface PinnedSite {
  id: string;
  title: string;
  url: string;
  iconType: "initials" | "icon" | "custom";
  iconValue: string; // Initials or Lucide icon name or image URL
  position?: number;
}

export interface SearchEngine {
  id: string;
  name: string;
  url: string;
  placeholder: string;
  shortcut: string; // e.g., "/g", "/d", "/w"
  icon: string; // Lucide icon name
}

export type PageTone = "black" | "navy" | "charcoal" | "light";

export interface UserSettings {
  userName: string;
  // Appearance: each of these is set on its own and never changes another
  pageTone: PageTone;
  themeId: string; // accent colour
  activeBackground: "orbit" | "topography" | "starfield" | "grid";
  clockStyle: "cyber" | "minimal" | "analog" | "flip" | "outline";
  roundedCorners: boolean;
  timeFormat24h: boolean;
  showSeconds: boolean;
  searchEngineId: string;
  showHexClock: boolean;
  aiPortalIds: string[];
  showWorkProgress?: boolean;
  workStart?: string;
  workEnd?: string;
}
