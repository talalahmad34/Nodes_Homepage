/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  type ChangeEvent,
  type CSSProperties,
} from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Settings,
  Cpu,
  X,
  Globe,
  User,
  Layers,
  Palette,
  Eye,
  FolderSync,
  Clock3,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Check,
} from "lucide-react";
import { PinnedSite, UserSettings } from "./types";
import {
  SCENES,
  THEMES,
  getScene,
  resolveAccent,
  switchScene,
} from "./lib/looks";
import {
  onSyncChange,
  readLocal,
  readSync,
  writeLocal,
  writeSync,
} from "./lib/storage";
import {
  isValidPinnedSite,
  sanitizePinnedSites,
  sanitizeSettings,
} from "./lib/settings";
import { matchPinnedSites } from "./lib/quickLaunch";
import { BACKGROUNDS, CLOCK_STYLES } from "./lib/settings";
import NetworkBackground from "./components/NetworkBackground";
import SkyGlow from "./components/SkyGlow";
import UndoToast from "./components/UndoToast";
import FuturisticClock from "./components/FuturisticClock";
import SearchConsole from "./components/SearchConsole";
import PinnedSites from "./components/PinnedSites";
import { BTN_HOVER, BTN_TAP, BTN_SPRING } from "./lib/motion";
import { ALL_AI_PORTALS } from "./lib/aiPortals";

const SETTINGS_KEY = "netgrid_settings";
const SITES_KEY = "netgrid_pinned_sites";

// Shared animated switch visual for the settings drawer toggles — the knob springs
// across on change and the whole track gives a light hover/press bounce.
function ToggleTrack({
  checked,
  accent,
}: {
  checked: boolean;
  accent: string;
}) {
  return (
    <motion.div
      className="w-8 h-4 rounded-full p-0.5 flex cursor-pointer transition-colors duration-250"
      style={{
        backgroundColor: checked ? accent : "var(--color-neutral-800)",
      }}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.92 }}
    >
      <motion.div
        className="w-3 h-3 rounded-full bg-black"
        animate={{ x: checked ? 16 : 0 }}
        transition={BTN_SPRING}
      />
    </motion.div>
  );
}

const DEFAULT_SITES: PinnedSite[] = [
  {
    id: "google",
    title: "Google",
    url: "https://google.com",
    iconType: "initials",
    iconValue: "GO",
  },
  {
    id: "github",
    title: "GitHub",
    url: "https://github.com",
    iconType: "initials",
    iconValue: "GH",
  },
  {
    id: "youtube",
    title: "YouTube",
    url: "https://youtube.com",
    iconType: "initials",
    iconValue: "YT",
  },
  {
    id: "stackoverflow",
    title: "StackOverflow",
    url: "https://stackoverflow.com",
    iconType: "initials",
    iconValue: "SO",
  },
];

// How long a removed node can be brought back
const UNDO_WINDOW_MS = 5000;

interface BackupPayload {
  settings?: Partial<UserSettings>;
  pinnedSites?: PinnedSite[];
}

// Parses and structurally validates a backup JSON string; returns null if the shape can't be trusted.
function parseBackupPayload(raw: string): BackupPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;

  const data = parsed as Record<string, unknown>;
  const result: BackupPayload = {};

  if (data.settings && typeof data.settings === "object") {
    result.settings = data.settings as Partial<UserSettings>;
  }
  if (Array.isArray(data.pinnedSites)) {
    if (!data.pinnedSites.every(isValidPinnedSite)) return null;
    result.pinnedSites = data.pinnedSites as PinnedSite[];
  }

  return result.settings || result.pinnedSites ? result : null;
}

export default function App() {
  const telemetryRef = useRef<HTMLTextAreaElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  // Settings saved by an older version can be missing newer fields (readLocal
  // returns the raw parsed JSON), so they're always rebuilt over the defaults.
  const [settings, setSettings] = useState<UserSettings>(() =>
    sanitizeSettings(readLocal<unknown>(SETTINGS_KEY, null)),
  );

  const [pinnedSites, setPinnedSites] = useState<PinnedSite[]>(() => {
    const parsed = readLocal<unknown>(SITES_KEY, null);
    if (!Array.isArray(parsed)) return DEFAULT_SITES;
    // Filter out ChatGPT / Gemini standard bookmarks to avoid duplication
    return sanitizePinnedSites(parsed).filter(
      (s) => s.id !== "chatgpt" && s.id !== "gemini",
    );
  });

  const [telemetryStatus, setTelemetryStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [localIp, setLocalIp] = useState<string | null>(null);

  // Sync writes are held back until the initial sync read below has finished —
  // otherwise this tab's stale local cache could overwrite newer synced data.
  const syncReadyRef = useRef(false);
  const settingsRef = useRef(settings);
  const pinnedSitesRef = useRef(pinnedSites);

  // Auto-save settings when updated (mirrors to localStorage + chrome.storage.sync)
  useEffect(() => {
    settingsRef.current = settings;
    writeLocal(SETTINGS_KEY, settings);
    if (syncReadyRef.current) writeSync(SETTINGS_KEY, settings);
  }, [settings]);

  // Auto-save pinned sites when updated (mirrors to localStorage + chrome.storage.sync)
  useEffect(() => {
    pinnedSitesRef.current = pinnedSites;
    writeLocal(SITES_KEY, pinnedSites);
    if (syncReadyRef.current) writeSync(SITES_KEY, pinnedSites);
  }, [pinnedSites]);

  // Pull the latest chrome.storage.sync copy (if any) shortly after the instant
  // local-cache paint, then keep following it, so edits made in another tab or on
  // another signed-in device show up here too.
  useEffect(() => {
    let cancelled = false;

    const applySynced = (key: string, value: unknown) => {
      if (key === SETTINGS_KEY && value && typeof value === "object") {
        setSettings((prev) => sanitizeSettings({ ...prev, ...value }));
      } else if (key === SITES_KEY && Array.isArray(value)) {
        setPinnedSites(sanitizePinnedSites(value));
      }
    };

    readSync([SETTINGS_KEY, SITES_KEY]).then((synced) => {
      if (cancelled) return;
      syncReadyRef.current = true;
      // Nothing synced yet for a key (first run on this account): seed it from here.
      if (SETTINGS_KEY in synced) {
        applySynced(SETTINGS_KEY, synced[SETTINGS_KEY]);
      } else {
        writeSync(SETTINGS_KEY, settingsRef.current);
      }
      if (SITES_KEY in synced) {
        applySynced(SITES_KEY, synced[SITES_KEY]);
      } else {
        writeSync(SITES_KEY, pinnedSitesRef.current);
      }
    });

    const unsubscribe = onSyncChange([SETTINGS_KEY, SITES_KEY], applySynced);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Escape closes the settings drawer
  useEffect(() => {
    if (!isSettingsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsSettingsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSettingsOpen]);

  // Sync state to telemetry text area ref when state updates
  useEffect(() => {
    if (
      telemetryRef.current &&
      document.activeElement !== telemetryRef.current
    ) {
      telemetryRef.current.value = JSON.stringify({ settings, pinnedSites });
    }
  }, [settings, pinnedSites, isSettingsOpen]);

  // Get actual local IP address on startup and listen for network changes
  useEffect(() => {
    const updateIp = () => {
      try {
        if (
          typeof chrome !== "undefined" &&
          chrome.system &&
          chrome.system.network
        ) {
          chrome.system.network.getNetworkInterfaces((interfaces) => {
            const ipv4Interface = interfaces.find(
              (iface) =>
                iface.address.includes(".") &&
                !iface.address.startsWith("127.0"),
            );
            if (ipv4Interface) {
              setLocalIp(ipv4Interface.address);
            }
          });
        }
      } catch {
        // Fail silent
      }
    };

    updateIp();

    if (
      typeof chrome !== "undefined" &&
      chrome.system &&
      chrome.system.network &&
      chrome.system.network.onNetworkLinkChanged
    ) {
      chrome.system.network.onNetworkLinkChanged.addListener(updateIp);
      return () => {
        chrome.system.network.onNetworkLinkChanged.removeListener(updateIp);
      };
    }
  }, []);

  // Quick launch: what's being typed in the search bar, matched against pinned sites.
  // The best match can be opened with Tab; every match lights up in the grid.
  const [quickQuery, setQuickQuery] = useState("");
  const quickMatches = useMemo(
    () => matchPinnedSites(quickQuery, pinnedSites),
    [quickQuery, pinnedSites],
  );
  const quickMatchIds = useMemo(
    () =>
      quickMatches.length > 0 ? new Set(quickMatches.map((s) => s.id)) : null,
    [quickMatches],
  );
  // Clicks the tile itself, so it launches exactly as a mouse click would.
  const openQuickMatch = () => {
    const top = quickMatches[0];
    if (!top) return;
    document
      .querySelector<HTMLElement>(`a[data-site-id="${CSS.escape(top.id)}"]`)
      ?.click();
  };

  const updateSettingField = (key: keyof UserSettings, value: any) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  // Toggles a model portal in/out of the pinned row; newly enabled ones are appended
  // to the end so the existing order of everything else never shifts underneath them.
  const toggleAiPortal = (id: string) => {
    setSettings((prev) => {
      const enabled = prev.aiPortalIds.includes(id);
      const next = enabled
        ? prev.aiPortalIds.filter((p) => p !== id)
        : [...prev.aiPortalIds, id];
      return { ...prev, aiPortalIds: next };
    });
  };

  const moveAiPortal = (id: string, direction: -1 | 1) => {
    setSettings((prev) => {
      const list = [...prev.aiPortalIds];
      const idx = list.indexOf(id);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= list.length) return prev;
      [list[idx], list[target]] = [list[target], list[idx]];
      return { ...prev, aiPortalIds: list };
    });
  };

  const handleAddSite = (site: Omit<PinnedSite, "id">) => {
    const newSite: PinnedSite = {
      ...site,
      id: Math.random().toString(36).substring(2, 9),
    };
    setPinnedSites((prev) => [...prev, newSite]);
  };

  const handleEditSite = (updated: PinnedSite) => {
    setPinnedSites((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s)),
    );
  };

  const handleDeleteSite = (id: string) => {
    const target = pinnedSites.find((s) => s.id === id);
    if (target) {
      setPinnedSites((prev) => prev.filter((s) => s.id !== id));
      setRemovedSites((prev) => [...prev, target]);
    }
  };

  // Nodes removed in the last few seconds. Each removal restarts the window, and Undo
  // brings back everything still in it.
  const [removedSites, setRemovedSites] = useState<PinnedSite[]>([]);
  useEffect(() => {
    if (removedSites.length === 0) return;
    const timer = setTimeout(() => setRemovedSites([]), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [removedSites]);

  const handleUndoDelete = () => {
    setPinnedSites((prev) => {
      const next = [...prev];
      for (const site of removedSites) {
        if (next.some((s) => s.id === site.id)) continue;
        // Back to its old slot, or the first free one if that has been filled since
        const slotTaken = next.some((s) => s.position === site.position);
        next.push(slotTaken ? { ...site, position: undefined } : site);
      }
      return next;
    });
    setRemovedSites([]);
  };

  // Shared entry point for both the paste-to-restore textarea and the file-upload import —
  // parses + structurally validates before ever touching state.
  const applyBackupPayload = (raw: string) => {
    const payload = parseBackupPayload(raw);
    if (!payload) {
      setTelemetryStatus({
        ok: false,
        message: "Please provide a valid backup JSON format.",
      });
      setTimeout(() => setTelemetryStatus(null), 4000);
      return;
    }

    if (payload.settings) {
      setSettings((prev) => sanitizeSettings({ ...prev, ...payload.settings }));
    }
    if (payload.pinnedSites) {
      setPinnedSites(sanitizePinnedSites(payload.pinnedSites));
      setRemovedSites([]);
    }
    setTelemetryStatus({ ok: true, message: "Backup restored successfully." });
    setTimeout(() => setTelemetryStatus(null), 4000);
  };

  const handleDownloadBackup = () => {
    const payload = JSON.stringify({ settings, pinnedSites }, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `nodes-homepage-backup-${dateStamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackupFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    file.text().then(applyBackupPayload);
  };

  // Human greeting calculator dependent on hours
  const calculateGreeting = () => {
    const currentHr = new Date().getHours();
    let bracket = "INITIATE";

    if (settings.userName) {
      bracket = settings.userName;
    }

    if (currentHr < 12) return `ACCESS_GRANTED: Good Morning, ${bracket}`;
    if (currentHr < 17) return `ACCESS_GRANTED: Good Afternoon, ${bracket}`;
    return `ACCESS_GRANTED: Good Evening, ${bracket}`;
  };

  const currentTheme =
    THEMES.find((th) => th.id === settings.themeId) || THEMES[0];
  const scene = getScene(settings.sceneId);
  // Exposed to CSS as --glow-rgb, which every accent-coloured style reads
  const accent = resolveAccent(settings);

  return (
    <div
      className="relative min-h-screen w-full flex flex-col items-center justify-between text-[var(--page-text)] overflow-x-hidden font-sans pb-3 sm:pb-5 select-none bg-transparent"
      data-scene={scene.id}
      style={{ "--glow-rgb": accent.rgb } as CSSProperties}
    >
      {/* Absolute solid background behind everything to keep -z-20 canvas visible */}
      <div className="absolute inset-0 bg-[var(--page-bg)] -z-30 pointer-events-none" />

      {/* Background Interactive Canvas Overlay */}
      <NetworkBackground
        type={settings.activeBackground}
        accent={accent.hex}
        light={scene.light}
      />

      {/* Technical Grid Overlay from Elegant Dark */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[var(--grid-opacity)] -z-10"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-white) 1px, transparent 1px), linear-gradient(90deg, var(--color-white) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      ></div>

      {/* Background Ambient radial spotlight matches user theme */}
      <div
        className="absolute inset-0 pointer-events-none -z-10 transition-all duration-1000"
        style={{
          background: `radial-gradient(circle at 50% 45%, ${currentTheme.spotlight}, transparent 75%)`,
        }}
      />

      {/* Faint horizon glow that follows the time of day */}
      <SkyGlow />

      {/* Floating System Header navigation styled to match Elegant Dark */}
      <header
        className="w-full max-w-none px-6 sm:px-10 pt-3 sm:pt-4 pb-2 flex justify-between items-center z-10 select-none border-b border-neutral-900/50"
        id="primary-app-header"
      >
        <div className="space-y-1 font-mono w-1/3">
          <div className="flex items-center gap-2">
            <div
              className="w-2.5 h-2.5 rounded-full animate-pulse"
              style={{
                backgroundColor: accent.hex,
                boxShadow: `0 0 10px ${accent.hex}`,
              }}
            ></div>
            <span
              className="text-xs uppercase tracking-[0.2em] font-bold"
              style={{ color: accent.hex }}
            >
              System Online
            </span>
          </div>
          <h2 className="text-xs tracking-widest text-neutral-400 uppercase">
            CORE_NODE // NETGRID-HK92
          </h2>
        </div>

        {/* Center greetings tag inline with header info */}
        <div className="flex justify-center w-1/3">
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center font-mono select-none"
          >
            <h2 className="text-xs md:text-sm text-neutral-100 font-bold tracking-wider uppercase font-mono px-3.5 py-1 bg-neutral-950/40 border border-neutral-900 rounded-full inline-block">
              {calculateGreeting()}
            </h2>
          </motion.div>
        </div>

        {/* Action controls button links & Network display from design */}
        <div className="flex items-center justify-end gap-6 w-1/3">
          <div className="text-right space-y-1 font-mono hidden sm:block font-medium">
            <div className="text-[10px] uppercase tracking-[0.2em] text-neutral-500">
              Network Latency
            </div>
            <div className="text-sm text-neutral-300">
              14.2ms <span className="text-neutral-600">/</span> 1.2gbps
            </div>
          </div>

          <motion.button
            whileHover={BTN_HOVER}
            whileTap={BTN_TAP}
            transition={BTN_SPRING}
            onClick={() => setIsSettingsOpen(true)}
            className="p-1.5 px-3 select-none text-neutral-300 rounded-lg border border-neutral-800 bg-neutral-950/80 hover:text-white hover:border-neutral-700 transition-colors cursor-pointer flex items-center gap-1.5 font-mono"
            id="control-settings-trigger-btn"
          >
            <Settings className="w-4 h-4 text-neutral-450" />
            <span className="text-xs uppercase tracking-wider">Config</span>
          </motion.button>
        </div>
      </header>

      {/* Main Body Centered Column */}
      <main className="w-full max-w-none px-6 sm:px-10 flex flex-col items-center justify-start pt-3 sm:pt-5 md:pt-6 space-y-2 md:space-y-3 lg:space-y-3.5 flex-grow z-10 py-1 sm:py-1.5">
        {/* 1. Futuristic Digital Clock Widget */}
        <FuturisticClock settings={settings} />

        {/* 2. Interactive Search terminal bar */}
        <SearchConsole
          settings={settings}
          updateSettings={updateSettingField}
          shortcutsEnabled={!isSettingsOpen}
          onQueryChange={setQuickQuery}
          topMatch={quickMatches[0] ?? null}
          onOpenMatch={openQuickMatch}
        />

        {/* 3. Pinned custom shortcut grid items */}
        <PinnedSites
          pinnedSites={pinnedSites}
          onAddSite={handleAddSite}
          onEditSite={handleEditSite}
          onDeleteSite={handleDeleteSite}
          onReorderSites={(reorderedSites) => setPinnedSites(reorderedSites)}
          highlightIds={quickMatchIds}
          shortcutsEnabled={!isSettingsOpen}
        />
      </main>

      {/* Footer Status Bar from Elegant Dark guidelines */}
      <footer className="w-full max-w-none px-6 sm:px-10 py-3 border-t border-neutral-800/40 mt-3 sm:mt-4 flex justify-between items-center text-[10.5px] uppercase tracking-[0.25em] text-neutral-400 z-10 font-mono">
        <div className="flex gap-3 sm:gap-6 font-medium">
          <span>Local IP: {localIp ?? "Unavailable"}</span>
          <span className="text-neutral-805 hidden sm:inline">|</span>
          <span className="hidden sm:inline">Gateway: Connected</span>
          <span className="text-neutral-805 hidden sm:inline">|</span>
          <span className="hidden sm:inline" title="NETGRID build version">
            v{__APP_VERSION__}
          </span>
        </div>
        <div className="flex gap-3 items-center font-medium">
          <div className="flex gap-1.5 items-center">
            <div
              className="w-1.5 h-3 rounded-xs"
              style={{ backgroundColor: accent.hex }}
            />
            <div
              className="w-1.5 h-3 rounded-xs"
              style={{ backgroundColor: accent.hex }}
            />
            <div
              className="w-1.5 h-3 rounded-xs"
              style={{ backgroundColor: accent.hex }}
            />
            <div className="w-1.5 h-3 rounded-xs bg-neutral-800" />
            <div className="w-1.5 h-3 rounded-xs bg-neutral-800" />
          </div>
          <span className="text-neutral-300">Secure Node Session Active</span>
        </div>
      </footer>

      <UndoToast
        sites={removedSites}
        accent={accent.hex}
        onUndo={handleUndoDelete}
      />

      {/* Slide-out Terminal Settings Drawer Panel */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
            {/* Backdrop click closer */}
            <div
              className="absolute inset-0 cursor-pointer"
              onClick={() => setIsSettingsOpen(false)}
            />

            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 180 }}
              className="relative w-full max-w-sm h-full bg-neutral-950 border-l border-neutral-800 p-6 flex flex-col justify-between font-mono z-10 shadow-2xl"
              id="settings-drawer-container"
            >
              {/* Corner notches decorations */}
              <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-neutral-700" />
              <div className="absolute bottom-0 left-0 w-2 h-2 border-b border-l border-neutral-700" />

              <div
                className="space-y-6 overflow-y-auto flex-grow max-h-[84vh] pr-2 scrollbar-none pb-4"
                id="calibration-drawer-scroller"
              >
                {/* Drawer header */}
                <div className="flex justify-between items-center pb-3 border-b border-neutral-900 select-none">
                  <span className="text-[11px] font-bold text-neutral-300 tracking-[0.25em] uppercase flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-accent" />
                    SYSTEM CALIBRATION
                  </span>
                  <motion.button
                    whileHover={{ scale: 1.15, rotate: 90 }}
                    whileTap={{ scale: 0.85 }}
                    transition={BTN_SPRING}
                    onClick={() => setIsSettingsOpen(false)}
                    aria-label="Close system calibration panel"
                    className="p-1 px-1.5 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>

                {/* Username handler field */}
                <div className="space-y-1.5">
                  <span className="text-[10px] text-neutral-500 uppercase tracking-widest block flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />
                    Operator Greeting Tag
                  </span>
                  <input
                    type="text"
                    value={settings.userName}
                    onChange={(e) =>
                      updateSettingField("userName", e.target.value)
                    }
                    placeholder="e.g. Initiator"
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg p-2 text-xs text-white placeholder-neutral-600 outline-none focus:border-neutral-700 transition-all font-mono"
                    id="username-setting-field"
                  />
                </div>

                {/* Scene picker: restyles the whole page at once */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block flex items-center gap-1.5 font-bold">
                    <Layers className="w-4 h-4" />
                    Scene
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {SCENES.map((option) => {
                      const isSelected = option.id === scene.id;
                      const optionAccent = resolveAccent({
                        sceneId: option.id,
                        themeId: (isSelected
                          ? settings
                          : (settings.sceneLooks[option.id] ?? option.look)
                        ).themeId,
                      }).hex;
                      return (
                        <motion.button
                          key={option.id}
                          whileHover={BTN_HOVER}
                          whileTap={BTN_TAP}
                          transition={BTN_SPRING}
                          onClick={() =>
                            setSettings((prev) => switchScene(prev, option.id))
                          }
                          aria-pressed={isSelected}
                          className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-neutral-900 text-white font-bold"
                              : "border-neutral-900 hover:border-neutral-800 text-neutral-500 hover:text-neutral-400"
                          }`}
                          style={{
                            borderColor: isSelected ? accent.hex : undefined,
                          }}
                        >
                          <span
                            className="flex items-center justify-center h-11 rounded border border-white/[0.1] text-base font-semibold"
                            style={{
                              backgroundColor: option.page,
                              color: optionAccent,
                            }}
                          >
                            12:45
                          </span>
                          <span className="block pt-1.5 px-0.5 text-[10.5px] uppercase tracking-wide">
                            {option.name}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Color theme selectors dashboard */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block flex items-center gap-1.5 font-bold">
                    <Palette className="w-4 h-4" />
                    Glow Prism Theme
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {THEMES.map((theme) => {
                      const isSelected = theme.id === settings.themeId;
                      return (
                        <motion.button
                          key={theme.id}
                          whileHover={{ scale: 1.02, x: 2 }}
                          whileTap={BTN_TAP}
                          transition={BTN_SPRING}
                          onClick={() =>
                            updateSettingField("themeId", theme.id)
                          }
                          className={`p-2.5 rounded-lg border text-xs text-left transition-colors flex items-center justify-between cursor-pointer focus:outline-none ${
                            isSelected
                              ? "bg-neutral-900 text-white"
                              : "border-neutral-900 hover:border-neutral-800 text-neutral-500 hover:text-neutral-400"
                          }`}
                          style={{
                            borderColor: isSelected ? accent.hex : undefined,
                          }}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{
                                backgroundColor: scene.light
                                  ? theme.accentOnLight
                                  : theme.accent,
                              }}
                            />
                            {theme.name}
                          </span>
                          {isSelected && (
                            <span className="text-[9px] opacity-65 font-bold">
                              [ACTIVE]
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Animated Background Selector options picker */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block flex items-center gap-1.5 font-bold">
                    <Eye className="w-4 h-4" />
                    Backdrop Visualizer Node
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {BACKGROUNDS.map((bgType) => {
                      const isSelected = settings.activeBackground === bgType;
                      return (
                        <motion.button
                          key={bgType}
                          whileHover={BTN_HOVER}
                          whileTap={BTN_TAP}
                          transition={BTN_SPRING}
                          onClick={() =>
                            updateSettingField("activeBackground", bgType)
                          }
                          className={`p-2 rounded text-[10.5px] text-center uppercase tracking-wide border transition-colors cursor-pointer ${
                            isSelected
                              ? "border-neutral-700 bg-neutral-900 text-white font-bold"
                              : "border-neutral-900 text-neutral-500 hover:text-neutral-400"
                          }`}
                        >
                          {bgType}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Clock Style Selector */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block flex items-center gap-1.5 font-bold">
                    <Clock3 className="w-4 h-4" />
                    Clock Face Style
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CLOCK_STYLES.map((style) => {
                      const isSelected = settings.clockStyle === style;
                      return (
                        <motion.button
                          key={style}
                          whileHover={BTN_HOVER}
                          whileTap={BTN_TAP}
                          transition={BTN_SPRING}
                          onClick={() =>
                            updateSettingField("clockStyle", style)
                          }
                          className={`p-2 rounded text-[10.5px] text-center uppercase tracking-wide border transition-colors cursor-pointer ${
                            isSelected
                              ? "border-neutral-700 bg-neutral-900 text-white font-bold"
                              : "border-neutral-900 text-neutral-500 hover:text-neutral-400"
                          }`}
                        >
                          {style}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* AI Model Portal Selector */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block flex items-center gap-1.5 font-bold">
                    <Sparkles className="w-4 h-4" />
                    AI Model Portals
                  </span>
                  <p className="text-[10px] text-neutral-500 leading-normal">
                    Select which model portals appear above the pinned node
                    grid.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ALL_AI_PORTALS.map((portal) => {
                      const isSelected = settings.aiPortalIds.includes(
                        portal.id,
                      );
                      return (
                        <motion.button
                          key={portal.id}
                          whileHover={BTN_HOVER}
                          whileTap={BTN_TAP}
                          transition={BTN_SPRING}
                          onClick={() => toggleAiPortal(portal.id)}
                          className={`p-2 rounded text-[10.5px] text-left uppercase tracking-wide border transition-colors cursor-pointer flex items-center justify-between gap-1 ${
                            isSelected
                              ? "border-neutral-700 bg-neutral-900 text-white font-bold"
                              : "border-neutral-900 text-neutral-500 hover:text-neutral-400"
                          }`}
                        >
                          {portal.name}
                          {isSelected && (
                            <Check
                              className="w-3 h-3 shrink-0"
                              style={{ color: accent.hex }}
                            />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Reorder pinned portals — arrow buttons instead of drag-and-drop to
                      stay keyboard-accessible, matching the pinned-node grid's pattern. */}
                  {settings.aiPortalIds.length > 1 && (
                    <div className="space-y-1 pt-1">
                      {settings.aiPortalIds.map((id, idx) => {
                        const portal = ALL_AI_PORTALS.find((p) => p.id === id);
                        if (!portal) return null;
                        return (
                          <div
                            key={id}
                            className="flex items-center justify-between text-[10px] font-mono text-neutral-400 bg-neutral-950 border border-neutral-900 rounded px-2 py-1"
                          >
                            <span className="uppercase tracking-wide">
                              {idx + 1}. {portal.name}
                            </span>
                            <div className="flex items-center gap-1">
                              <motion.button
                                whileHover={{ scale: 1.15 }}
                                whileTap={{ scale: 0.85 }}
                                transition={BTN_SPRING}
                                disabled={idx === 0}
                                onClick={() => moveAiPortal(id, -1)}
                                aria-label={`Move ${portal.name} earlier`}
                                className="p-0.5 rounded hover:bg-neutral-800 disabled:opacity-25 disabled:cursor-not-allowed text-neutral-400 hover:text-white transition-colors cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </motion.button>
                              <motion.button
                                whileHover={{ scale: 1.15 }}
                                whileTap={{ scale: 0.85 }}
                                transition={BTN_SPRING}
                                disabled={
                                  idx === settings.aiPortalIds.length - 1
                                }
                                onClick={() => moveAiPortal(id, 1)}
                                aria-label={`Move ${portal.name} later`}
                                className="p-0.5 rounded hover:bg-neutral-800 disabled:opacity-25 disabled:cursor-not-allowed text-neutral-400 hover:text-white transition-colors cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </motion.button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Default Search Engine router calibrator */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block flex items-center gap-1.5 font-bold">
                    <Globe className="w-4 h-4" />
                    Default Search Engine
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: "duckduckgo", name: "DuckDuckGo" },
                      { id: "google", name: "Google" },
                      { id: "github", name: "GitHub" },
                      { id: "youtube", name: "YouTube" },
                      { id: "wikipedia", name: "Wikipedia" },
                    ].map((engine) => {
                      const isSelected = settings.searchEngineId === engine.id;
                      return (
                        <motion.button
                          key={engine.id}
                          whileHover={BTN_HOVER}
                          whileTap={BTN_TAP}
                          transition={BTN_SPRING}
                          onClick={() =>
                            updateSettingField("searchEngineId", engine.id)
                          }
                          className={`p-2 rounded text-[10.5px] text-center uppercase tracking-wide border transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-neutral-900 text-white font-bold"
                              : "border-neutral-900 text-neutral-500 hover:text-neutral-400"
                          }`}
                          style={{
                            borderColor: isSelected ? accent.hex : undefined,
                          }}
                        >
                          {engine.name}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Switch checklist fields */}
                <div className="space-y-3 pt-3 border-t border-neutral-900">
                  <span className="text-xs text-neutral-400 uppercase tracking-widest block select-none font-bold">
                    Toggles & Calibrations
                  </span>

                  {/* 24 Hour clock toggle */}
                  <label className="flex items-center justify-between text-xs text-neutral-350 hover:text-white cursor-pointer py-1.5">
                    <span>Use 24-Hour Time Format</span>
                    <input
                      type="checkbox"
                      checked={settings.timeFormat24h}
                      onChange={(e) =>
                        updateSettingField("timeFormat24h", e.target.checked)
                      }
                      className="sr-only"
                    />
                    <ToggleTrack
                      checked={settings.timeFormat24h}
                      accent={accent.hex}
                    />
                  </label>

                  {/* Seconds clock toggle */}
                  <label className="flex items-center justify-between text-xs text-neutral-350 hover:text-white cursor-pointer py-1.5">
                    <span>Show Live Seconds readout</span>
                    <input
                      type="checkbox"
                      checked={settings.showSeconds}
                      onChange={(e) =>
                        updateSettingField("showSeconds", e.target.checked)
                      }
                      className="sr-only"
                    />
                    <ToggleTrack
                      checked={settings.showSeconds}
                      accent={accent.hex}
                    />
                  </label>

                  {/* Binary Clock indicator toggle */}
                  <label className="flex items-center justify-between text-xs text-neutral-350 hover:text-white cursor-pointer py-1.5">
                    <span>Binary Clock Matrix overlay</span>
                    <input
                      type="checkbox"
                      checked={settings.showHexClock}
                      onChange={(e) =>
                        updateSettingField("showHexClock", e.target.checked)
                      }
                      className="sr-only"
                    />
                    <ToggleTrack
                      checked={settings.showHexClock}
                      accent={accent.hex}
                    />
                  </label>

                  {/* Work Hours Progress Tracker Toggle */}
                  <label className="flex items-center justify-between text-xs text-neutral-350 hover:text-white cursor-pointer py-1.5">
                    <span>Work Hours Tracker overlay</span>
                    <input
                      type="checkbox"
                      checked={!!settings.showWorkProgress}
                      onChange={(e) => {
                        setSettings((prev) => ({
                          ...prev,
                          showWorkProgress: e.target.checked,
                          workStart: prev.workStart || "09:00",
                          workEnd: prev.workEnd || "17:00",
                        }));
                      }}
                      className="sr-only"
                    />
                    <ToggleTrack
                      checked={!!settings.showWorkProgress}
                      accent={accent.hex}
                    />
                  </label>

                  {settings.showWorkProgress && (
                    <div
                      className="pl-4 pb-2 flex gap-4 text-xs font-mono select-none"
                      id="work-hours-adjust-inputs"
                    >
                      <div className="flex flex-col">
                        <span className="text-neutral-500 text-[9px] uppercase tracking-wider mb-1">
                          Shift Start
                        </span>
                        <input
                          type="time"
                          value={settings.workStart || "09:00"}
                          onChange={(e) => {
                            // Empty while the field is cleared or half-typed
                            if (e.target.value)
                              updateSettingField("workStart", e.target.value);
                          }}
                          className="w-24 bg-neutral-900 border border-neutral-800 rounded p-1 text-center outline-none text-white focus:border-neutral-700 text-[10.5px] [color-scheme:var(--scheme)]"
                        />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-neutral-500 text-[9px] uppercase tracking-wider mb-1">
                          Shift End
                        </span>
                        <input
                          type="time"
                          value={settings.workEnd || "17:00"}
                          onChange={(e) => {
                            if (e.target.value)
                              updateSettingField("workEnd", e.target.value);
                          }}
                          className="w-24 bg-neutral-900 border border-neutral-800 rounded p-1 text-center outline-none text-white focus:border-neutral-700 text-[10.5px] [color-scheme:var(--scheme)]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* 5. System Configuration Backup (JSON) */}
                <div
                  className="space-y-2.5 pt-4 border-t border-neutral-900"
                  id="system-telemetry-backup-wrapper"
                >
                  <span className="text-[11px] text-neutral-400 uppercase tracking-widest block font-bold flex items-center gap-1.5">
                    <FolderSync
                      className="w-3.5 h-3.5"
                      style={{ color: accent.hex }}
                    />
                    TELEMETRY CALIBRATION BACKUP
                  </span>
                  <p className="text-[10px] text-neutral-500 leading-normal">
                    Export or import customized system nodes (bookmarks) and
                    setup parameters — copy/paste the JSON below, or
                    download/import it as a file.
                  </p>

                  <textarea
                    ref={telemetryRef}
                    defaultValue={JSON.stringify({ settings, pinnedSites })}
                    onClick={(e) => {
                      (e.target as HTMLTextAreaElement).select();
                    }}
                    className="w-full h-18 bg-neutral-900 border border-neutral-800 rounded-lg p-2 text-[9.5px] text-neutral-400 outline-none font-mono focus:border-neutral-700 select-all cursor-pointer leading-tight resize-none scrollbar-none"
                    placeholder="Telemetry backup string..."
                    id="system-telemetry-backup-data-field"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <motion.button
                      whileHover={BTN_HOVER}
                      whileTap={BTN_TAP}
                      transition={BTN_SPRING}
                      type="button"
                      onClick={() => {
                        if (telemetryRef.current) {
                          navigator.clipboard.writeText(
                            telemetryRef.current.value,
                          );
                        }
                      }}
                      className="p-1.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded text-[10px] uppercase font-bold tracking-wider cursor-pointer transition-colors text-center select-none"
                    >
                      Copy Telemetry
                    </motion.button>
                    <motion.button
                      whileHover={BTN_HOVER}
                      whileTap={BTN_TAP}
                      transition={BTN_SPRING}
                      type="button"
                      onClick={() =>
                        applyBackupPayload(telemetryRef.current?.value || "")
                      }
                      className="p-1.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded text-[10px] uppercase font-bold tracking-wider cursor-pointer transition-colors text-center select-none"
                    >
                      Restore System
                    </motion.button>
                    <motion.button
                      whileHover={BTN_HOVER}
                      whileTap={BTN_TAP}
                      transition={BTN_SPRING}
                      type="button"
                      onClick={handleDownloadBackup}
                      className="p-1.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded text-[10px] uppercase font-bold tracking-wider cursor-pointer transition-colors text-center select-none"
                    >
                      Download File
                    </motion.button>
                    <motion.button
                      whileHover={BTN_HOVER}
                      whileTap={BTN_TAP}
                      transition={BTN_SPRING}
                      type="button"
                      onClick={() => backupFileInputRef.current?.click()}
                      className="p-1.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded text-[10px] uppercase font-bold tracking-wider cursor-pointer transition-colors text-center select-none"
                    >
                      Import File
                    </motion.button>
                    <input
                      ref={backupFileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportBackupFile}
                      className="hidden"
                      id="system-telemetry-backup-file-input"
                    />
                  </div>
                  {telemetryStatus && (
                    <div
                      className={`text-[10px] font-mono px-2 py-1.5 rounded border ${
                        telemetryStatus.ok
                          ? "border-emerald-500/30 text-emerald-400 bg-emerald-500/5"
                          : "border-rose-500/30 text-rose-400 bg-rose-500/5"
                      }`}
                      role="status"
                    >
                      {telemetryStatus.message}
                    </div>
                  )}
                </div>
              </div>

              {/* Close / Return safe button */}
              <motion.button
                whileHover={BTN_HOVER}
                whileTap={BTN_TAP}
                transition={BTN_SPRING}
                onClick={() => setIsSettingsOpen(false)}
                className={`w-full p-2 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 font-bold hover:text-white transition-colors text-xs rounded-lg uppercase tracking-wider cursor-pointer mt-6 select-none`}
              >
                Sync adjustments
              </motion.button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
