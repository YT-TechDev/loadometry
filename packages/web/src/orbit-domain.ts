// Lower binary64 bounds on sin(pi / count) for counts 6 through 32.
// Keep in sync with src/orbit.rs. A lower bound makes the strict comparison
// conservative independently of platform trigonometric rounding.
const minimumHalfChord = [
  0.5, 0.4338837391175581, 0.3826834323650897, 0.3420201433256687,
  0.3090169943749474, 0.28173255684142967, 0.25881904510252074,
  0.23931566428755777, 0.2225209339563144, 0.20791169081775931,
  0.19509032201612825, 0.1837495178165703, 0.17364817766693033,
  0.1645945902807339, 0.15643446504023087, 0.14904226617617444,
  0.14231483827328512, 0.13616664909624657, 0.13052619222005157,
  0.12533323356430423, 0.12053668025532305, 0.11609291412523022,
  0.11196447610330786, 0.10811901842394175, 0.10452846326765347,
  0.10116832198743217, 0.09801714032956059,
] as const;

// The caller has checked the individual geometry bounds and integer count.
export function orbitDisjoint(
  count: number,
  radius: number,
  size: number,
): boolean {
  return (
    size <= radius / 2 &&
    (count < 6 || size < radius * minimumHalfChord[count - 6])
  );
}
