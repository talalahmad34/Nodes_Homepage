/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import { skyGlowBackground } from "../lib/timeOfDay";

const REFRESH_MS = 5 * 60 * 1000;

// A faint static gradient that follows the time of day. It only repaints every few
// minutes, plus whenever a tab left in the background is shown again.
export default function SkyGlow() {
  const [background, setBackground] = useState(() =>
    skyGlowBackground(new Date()),
  );

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setBackground(skyGlowBackground(new Date()));
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return (
    <div
      className="absolute inset-0 pointer-events-none -z-10"
      style={{ background }}
      id="sky-glow"
    />
  );
}
