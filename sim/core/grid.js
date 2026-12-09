// Hex grid for one fight: 8 rows x 7 columns. Rows 0-3 belong to team B (mirrored), rows 4-7 to team A.
// "Odd-r" offset layout: odd rows are shifted half a hex to the right, as on the TFT board.

export const ROWS = 8;
export const COLS = 7;

export const key = (r, c) => r * COLS + c;
export const inside = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

function cube(r, c) {
  const x = c - (r - (r & 1)) / 2;
  return [x, -x - r, r];
}

export function distance(a, b) {
  const [x1, y1, z1] = cube(a.r, a.c);
  const [x2, y2, z2] = cube(b.r, b.c);
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2), Math.abs(z1 - z2));
}

const EVEN = [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
const ODD = [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]];
export function neighbours(r, c) {
  return ((r & 1) ? ODD : EVEN).map(([dr, dc]) => ({ r: r + dr, c: c + dc })).filter((p) => inside(p.r, p.c));
}

// Converts a team's own board position (row 0 = front row, col 0 = left as the player sees it) to fight coordinates.
export function place(team, row, col) {
  return team === 0 ? { r: 4 + row, c: col } : { r: 3 - row, c: COLS - 1 - col };
}

// Breadth-first search for the next hex to step on, towards any hex within `range` of `goal`.
// `blocked(r, c)` says whether a hex is taken. Returns null when no path exists or already in range.
export function nextStep(from, goal, range, blocked) {
  if (distance(from, goal) <= range) return null;
  const start = key(from.r, from.c);
  const parent = new Map([[start, -1]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    for (const n of neighbours(cur.r, cur.c)) {
      const k = key(n.r, n.c);
      if (parent.has(k) || blocked(n.r, n.c)) continue;
      parent.set(k, key(cur.r, cur.c));
      if (distance(n, goal) <= range) {
        let s = k;
        while (parent.get(s) !== start) s = parent.get(s);
        return { r: Math.floor(s / COLS), c: s % COLS };
      }
      queue.push(n);
    }
  }
  return null;
}
