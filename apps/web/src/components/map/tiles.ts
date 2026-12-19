import type { MapOrigin } from '@molodost/shared';
import type { Point } from './geometry';

const edge = 256;
const turn = 2 * Math.PI;
const radians = Math.PI / 180;

// Normalised Web Mercator world, with the metre scale fixed at the address.
// Both the marker and route use the same local east/south coordinate system.
function project({ lat, lon }: MapOrigin) {
  const phi = lat * radians;
  return {
    x: (lon + 180) / 360,
    y: 0.5 - Math.asinh(Math.tan(phi)) / turn,
    circumference: turn * 6378137 * Math.cos(phi),
  };
}

export function coordinates(origin: MapOrigin, offset: Point) {
  const { x, y, circumference } = project(origin);
  const lat = Math.atan(Math.sinh((0.5 - y - offset.y / circumference) * turn)) / radians;
  const lon = (x + offset.x / circumference) * 360 - 180;
  return { lat, lon: lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon };
}

export function tileGrid(origin: MapOrigin, level: number) {
  const { x, y, circumference } = project(origin);
  // Prefer native tile resolution so the street labels stay sharp.
  const zoom = Math.round(Math.log2(circumference / edge)) + level - 2;
  const count = 2 ** zoom;
  const size = count * edge;
  const ratio = size / circumference;

  function visible(left: number, top: number, width: number, height: number) {
    const tiles: { x: number; y: number; url: string }[] = [];
    if (!width || !height) return tiles;
    const px = Math.round(x * size + left * ratio);
    const py = Math.round(y * size + top * ratio);
    for (let i = Math.floor(px / edge); i * edge < px + width; i++) {
      const column = (i + count) % count;
      for (let j = Math.max(0, Math.floor(py / edge)); j < count && j * edge < py + height; j++) {
        tiles.push({
          x: i * edge - px,
          y: j * edge - py,
          url: `https://tile.openstreetmap.org/${zoom}/${column}/${j}.png`,
        });
      }
    }
    return tiles;
  }

  return { ratio, visible };
}
