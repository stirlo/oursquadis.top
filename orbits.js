export const TAU = 2 * Math.PI;
export const YEAR_DAYS = 365.25;
export const HALLEY_START = Date.UTC(1986, 1, 9);
export const HALLEY_END = Date.UTC(2061, 6, 28);
export const HALLEY_YEARS = (HALLEY_END - HALLEY_START) / (86_400_000 * YEAR_DAYS);

// Tilt, positive sidereal day and eccentricity. Tilts beyond 90° account for retrograde spin.
export const elements = {
  Mercury: [0.034, 58.646, 0.2056],
  Venus: [177.36, 243.02, 0.0068],
  Earth: [23.44, 0.9973, 0.0167, [['Moon', 0.273, 5, 27.322, 0xd0ccc5]]],
  Mars: [25.19, 1.026, 0.0934, [['Phobos', 0.0033, 2.8, 0.319, 0x8c7d71], ['Deimos', 0.0018, 4.4, 1.263, 0xb5a28c]]],
  Jupiter: [3.13, 0.414, 0.0489, [
    ['Io', 0.0255, 6, 1.769, 0xefcf7c], ['Europa', 0.0218, 8.5, 3.551, 0xc3b396],
    ['Ganymede', 0.0368, 11, 7.155, 0xa7a19d], ['Callisto', 0.0337, 15.5, 16.689, 0x938b89],
  ]],
  Saturn: [26.73, 0.444, 0.0565, [
    ['Enceladus', 0.0042, 4, 1.370, 0xd9dfe3], ['Rhea', 0.0127, 6, 4.518, 0x9d9c9c],
    ['Titan', 0.0432, 9.5, 15.945, 0xca9c51], ['Iapetus', 0.0123, 14, 79.321, 0xb6a79b],
  ]],
  Uranus: [97.77, 0.718, 0.0463, [
    ['Miranda', 0.0093, 4, 1.413, 0xbbbfca], ['Ariel', 0.0227, 6, 2.52, 0xc9c1b7],
    ['Umbriel', 0.023, 8, 4.144, 0x8b8990], ['Titania', 0.031, 10, 8.706, 0xaaa09d],
    ['Oberon', 0.030, 13, 13.463, 0x9e989a],
  ]],
  Neptune: [28.32, 0.671, 0.0095, [['Triton', 0.0549, 5, -5.877, 0xb9b4ca]]],
};

/** Solve the same periodic equation regardless of frame size or elapsed time. */
export function eccentricAnomaly(mean, eccentricity) {
  const wrapped = ((mean + Math.PI) % TAU + TAU) % TAU - Math.PI;
  let angle = eccentricity < 0.8 ? wrapped : Math.sign(wrapped) * Math.PI;
  for (let i = 0; i < 16; i++) {
    const correction = (angle - eccentricity * Math.sin(angle) - wrapped) / (1 - eccentricity * Math.cos(angle));
    angle -= correction;
    if (Math.abs(correction) < 1e-10) break;
  }
  return angle;
}
