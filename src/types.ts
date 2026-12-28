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

export type SceneId = "netgrid" | "blueprint" | "ember" | "arctic";

// The parts of a look that can be changed on their own within a scene
export interface SceneLook {
  themeId: string;
  activeBackground: "orbit" | "topography" | "starfield" | "grid";
  clockStyle: "cyber" | "minimal" | "analog" | "flip" | "outline";
}

export interface UserSettings extends SceneLook {
  userName: string;
  sceneId: SceneId;
  // What each scene was last set to, restored when switching back to it
  sceneLooks: Partial<Record<SceneId, SceneLook>>;
  timeFormat24h: boolean;
  showSeconds: boolean;
  searchEngineId: string;
  showHexClock: boolean;
  aiPortalIds: string[];
  showWorkProgress?: boolean;
  workStart?: string;
  workEnd?: string;
}
