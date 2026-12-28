/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

interface SkyStop {
  hour: number;
  rgb: [number, number, number];
  alpha: number;
  x: number; // horizontal position of the glow, % of the page width
}

// The glow along the bottom of the page through the day: indigo at night, rose at dawn
// on the left, pale blue by day, orange at dusk on the right. Kept faint so the chosen
// theme colour still leads. First and last stops match, so midnight is seamless.
const SKY: SkyStop[] = [
  { hour: 0, rgb: [67, 64, 160], alpha: 0.13, x: 50 },
  { hour: 5, rgb: [67, 64, 160], alpha: 0.13, x: 50 },
  { hour: 6.5, rgb: [244, 130, 130], alpha: 0.13, x: 22 },
  { hour: 9, rgb: [125, 175, 230], alpha: 0.09, x: 35 },
  { hour: 16, rgb: [125, 175, 230], alpha: 0.09, x: 65 },
  { hour: 18.5, rgb: [240, 115, 65], alpha: 0.13, x: 78 },
  { hour: 20.5, rgb: [125, 75, 180], alpha: 0.13, x: 65 },
  { hour: 22, rgb: [67, 64, 160], alpha: 0.13, x: 50 },
  { hour: 24, rgb: [67, 64, 160], alpha: 0.13, x: 50 },
];

// CSS background for the sky glow at a given local time, blended between the two
// nearest stops.
export function skyGlowBackground(date: Date): string {
  const hour = date.getHours() + date.getMinutes() / 60;
  const nextIdx = SKY.findIndex((s) => s.hour > hour);
  const from = SKY[nextIdx - 1];
  const to = SKY[nextIdx];
  const t = (hour - from.hour) / (to.hour - from.hour);
  const mix = (a: number, b: number) => a + (b - a) * t;

  const rgb = from.rgb.map((c, i) => Math.round(mix(c, to.rgb[i]))).join(", ");
  const alpha = mix(from.alpha, to.alpha).toFixed(3);
  const x = mix(from.x, to.x).toFixed(1);
  return `radial-gradient(ellipse 85% 65% at ${x}% 100%, rgba(${rgb}, ${alpha}), transparent 72%)`;
}
