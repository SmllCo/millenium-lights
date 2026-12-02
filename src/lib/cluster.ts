// Our own light clustering (same idea as supercluster, which MapLibre uses inside), so clusters stay put
// while the globe is dragged.
//
// Why not MapLibre's built-in clustering: on the globe, MapLibre quietly changes the zoom when the centre
// moves north or south (to keep the globe the same size on screen). Built-in clusters are picked by whole
// zoom levels, so a simple drag over Europe or South America could cross a level and regroup every cluster.
// Here the level is chosen by the map (from a zoom corrected for latitude, with a small margin), and the
// clusters for each level are computed once for the whole world.
//
// Levels 0..maxZoom hold clusters; level maxZoom + 1 holds the individual lights. Each cluster knows the
// clusters/lights of the next level that formed it, which gives "which lights are in this cluster" and
// "at which level does it split" for taps.

export type ClusterInput = { id: string; lon: number; lat: number; color: 'blue' | 'white' };

type Node = {
  x: number; y: number;     // Web Mercator, 0..1
  n: number; w: number;     // number of lights, how many of them are white
  id?: string; c?: 'w' | 'b';   // only for single lights
  kids: number[];           // indices in the next level
};

const lonX = (lon: number) => lon / 360 + .5;
const latY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  const y = .5 - (.25 * Math.log((1 + s) / (1 - s))) / Math.PI;
  return y < 0 ? 0 : y > 1 ? 1 : y;
};
const xLon = (x: number) => (x - .5) * 360;
const yLat = (y: number) => (360 * Math.atan(Math.exp((180 - y * 360) * Math.PI / 180))) / Math.PI - 90;

export class LightClusters {
  private levels: Node[][] = [];
  private solo = new Map<string, number>();   // light id → first level where it is shown on its own
  constructor(private radius = 22, readonly maxZoom = 10, private extent = 512) {}

  load(points: ClusterInput[]) {
    const raw: Node[] = points.map((p) => ({ x: lonX(p.lon), y: latY(p.lat), n: 1, w: p.color === 'white' ? 1 : 0, id: p.id, c: p.color === 'white' ? 'w' : 'b', kids: [] }));
    const levels: Node[][] = new Array(this.maxZoom + 2);
    levels[this.maxZoom + 1] = raw;
    for (let z = this.maxZoom; z >= 0; z--) levels[z] = this.cluster(levels[z + 1], z);
    this.levels = levels;
    // once a light is on its own it stays on its own at every closer level, so the lowest one is enough
    const solo = new Map<string, number>();
    for (let z = 0; z <= this.maxZoom + 1; z++) for (const d of levels[z]) if (d.n === 1 && d.id && !solo.has(d.id)) solo.set(d.id, z);
    this.solo = solo;
    return this;
  }

  /** Groups the nodes of the next level at zoom level z. */
  private cluster(prev: Node[], z: number): Node[] {
    const r = this.radius / (this.extent * 2 ** z), r2 = r * r;
    const cells = new Map<number, number[]>(), size = Math.ceil(1 / r) + 1;
    const key = (cx: number, cy: number) => cy * size + cx;
    prev.forEach((p, i) => { const k = key(Math.floor(p.x / r), Math.floor(p.y / r)); const a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]); });
    const used = new Uint8Array(prev.length), out: Node[] = [];
    for (let i = 0; i < prev.length; i++) {
      if (used[i]) continue;
      const p = prev[i]; used[i] = 1;
      const cx = Math.floor(p.x / r), cy = Math.floor(p.y / r), group = [i];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = cells.get(key(cx + dx, cy + dy)); if (!a) continue;
        for (const j of a) {
          if (used[j]) continue;
          const q = prev[j], ex = q.x - p.x, ey = q.y - p.y;
          if (ex * ex + ey * ey <= r2) { used[j] = 1; group.push(j); }
        }
      }
      if (group.length === 1) { out.push({ ...p, kids: [i] }); continue; }
      let n = 0, w = 0, sx = 0, sy = 0;
      for (const j of group) { const q = prev[j]; n += q.n; w += q.w; sx += q.x * q.n; sy += q.y * q.n; }
      out.push({ x: sx / n, y: sy / n, n, w, kids: group });
    }
    return out;
  }

  private level(z: number) { return Math.max(0, Math.min(this.maxZoom + 1, Math.floor(z))); }

  /** GeoJSON for one level: clusters carry point_count / w / cluster_id, single lights carry id / c. */
  features(z: number) {
    const L = this.level(z), nodes = this.levels[L] || [];
    return {
      type: 'FeatureCollection',
      features: nodes.map((d, i) => ({
        type: 'Feature',
        properties: d.n > 1 ? { cluster: true, cluster_id: L * 1e7 + i, point_count: d.n, w: d.w } : { id: d.id, c: d.c },
        geometry: { type: 'Point', coordinates: [xLon(d.x), yLat(d.y)] },
      })),
    };
  }

  /** The first level at which a light is shown on its own (not inside a cluster). */
  soloLevel(id: string): number { return this.solo.get(id) ?? this.maxZoom + 1; }

  /** The ids of the lights inside a cluster (up to limit). */
  leaves(clusterId: number, limit = Infinity): string[] {
    const L = Math.floor(clusterId / 1e7), i = clusterId % 1e7, out: string[] = [];
    const walk = (z: number, k: number) => {
      if (out.length >= limit) return;
      const d = this.levels[z]?.[k]; if (!d) return;
      if (z === this.maxZoom + 1) { if (d.id) out.push(d.id); return; }
      for (const c of d.kids) { walk(z + 1, c); if (out.length >= limit) return; }
    };
    walk(L, i);
    return out;
  }

  /** The level at which a cluster splits into more than one cluster or light. */
  expansionZoom(clusterId: number): number {
    let z = Math.floor(clusterId / 1e7), d = this.levels[z]?.[clusterId % 1e7];
    while (d && z <= this.maxZoom) {
      if (d.kids.length !== 1) return z + 1;
      d = this.levels[z + 1][d.kids[0]]; z++;
    }
    return z;
  }
}

/**
 * Picks the clustering level with a small margin, so a zoom resting right on a level boundary
 * doesn't flicker between two groupings. Returns the level to show.
 */
export function pickLevel(current: number, zoom: number, margin = .15) {
  if (current < 0) return Math.floor(zoom);
  if (zoom >= current + 1 + margin || zoom < current - margin) return Math.floor(zoom);
  return current;
}
