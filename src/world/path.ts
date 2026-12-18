/**
 * The run's centreline: x as a function of z. Either a sum of sine waves (`center`, the old gentle sway)
 * or hand-drawn control points (`path`, [z, x] pairs) joined by a smooth Catmull-Rom curve, or both added
 * together. Control points are what give a course real corners: S-bends, chicanes and near-hairpins.
 */
export type CenterSpec = [number, number, number][];
export type PathSpec = [number, number][];

export function makeCx(center: CenterSpec, path?: PathSpec): (z: number) => number {
  const P = path && path.length > 1 ? [...path].sort((a, b) => a[0] - b[0]) : null;
  const tangent = (i: number): number => {
    if (!P) return 0;
    if (i <= 0 || i >= P.length - 1) return 0; // ends run straight
    return (P[i + 1][1] - P[i - 1][1]) / (P[i + 1][0] - P[i - 1][0]);
  };
  const M = P ? P.map((_, i) => tangent(i)) : [];
  return (z: number): number => {
    let x = 0;
    for (const [a, f, p] of center) x += a * Math.sin(z * f + p);
    if (!P) return x;
    if (z <= P[0][0]) return x + P[0][1];
    if (z >= P[P.length - 1][0]) return x + P[P.length - 1][1];
    let i = 0;
    while (i < P.length - 2 && z > P[i + 1][0]) i++;
    const [z0, x0] = P[i], [z1, x1] = P[i + 1], h = z1 - z0, t = (z - z0) / h, t2 = t * t, t3 = t2 * t;
    return x + (2 * t3 - 3 * t2 + 1) * x0 + (t3 - 2 * t2 + t) * h * M[i] + (-2 * t3 + 3 * t2) * x1 + (t3 - t2) * h * M[i + 1];
  };
}

/** Curvature-ish measure (1/m) of the centreline at z: positive bends towards -x. */
export function bendAt(cx: (z: number) => number, z: number, e = 12): number {
  return -(cx(z + e) - 2 * cx(z) + cx(z - e)) / (e * e);
}
