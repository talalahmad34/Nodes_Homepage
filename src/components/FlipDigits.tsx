/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from "react";

// One split-flap card. When the digit changes, the old top half falls forward to reveal
// the new one, then the new bottom half drops into place. The motion is CSS (.flap-* in
// index.css); remounting the moving halves by key is what replays it.
function Flap({ digit }: { digit: string }) {
  const [shown, setShown] = useState({ current: digit, previous: digit });
  if (shown.current !== digit) {
    setShown({ current: digit, previous: shown.current });
  }
  const { current, previous } = shown;

  return (
    <span className="flap">
      <span className="flap-half flap-top">
        <span>{current}</span>
      </span>
      <span className="flap-half flap-bottom">
        <span>{previous}</span>
      </span>
      {current !== previous && (
        <span key={current} className="contents">
          <span className="flap-half flap-top flap-fall">
            <span>{previous}</span>
          </span>
          <span className="flap-half flap-bottom flap-land">
            <span>{current}</span>
          </span>
        </span>
      )}
    </span>
  );
}

export default function FlipDigits({ value }: { value: string }) {
  return (
    <span className="inline-flex gap-[0.06em]" role="text" aria-label={value}>
      {value.split("").map((digit, i) => (
        <span key={i}>
          <Flap digit={digit} />
        </span>
      ))}
    </span>
  );
}
