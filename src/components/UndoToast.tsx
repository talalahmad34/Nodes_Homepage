/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { motion, AnimatePresence } from "motion/react";
import { Undo2 } from "lucide-react";
import { PinnedSite } from "../types";
import { BTN_HOVER, BTN_SPRING, BTN_TAP } from "../lib/motion";

interface UndoToastProps {
  // Nodes removed within the undo window; the toast shows while there are any.
  sites: PinnedSite[];
  accent: string;
  onUndo: () => void;
}

export default function UndoToast({ sites, accent, onUndo }: UndoToastProps) {
  return (
    <div
      className="fixed bottom-6 inset-x-0 z-40 flex justify-center px-4 pointer-events-none"
      role="status"
    >
      <AnimatePresence>
        {sites.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto flex items-center gap-4 max-w-full pl-4 pr-2 py-2 rounded-xl border border-white/[0.1] bg-neutral-950/95 shadow-2xl font-mono text-xs text-neutral-300"
            id="undo-toast"
          >
            <span className="truncate">
              {sites.length === 1
                ? `Removed ${sites[0].title}`
                : `Removed ${sites.length} nodes`}
            </span>
            <motion.button
              type="button"
              whileHover={BTN_HOVER}
              whileTap={BTN_TAP}
              transition={BTN_SPRING}
              onClick={onUndo}
              className="flex items-center gap-1.5 shrink-0 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] font-bold transition-colors cursor-pointer"
              style={{ color: accent }}
              id="undo-delete-btn"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
