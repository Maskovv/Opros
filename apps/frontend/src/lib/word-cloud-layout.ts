type Box = { width: number; height: number };
type Point = { x: number; y: number };
type Rectangle = { left: number; top: number; right: number; bottom: number };

const cellSize = 64;
const samples = 48;
const radiusStep = 6;

export function cloudWordWeight(frequency: number, maxFrequency: number) {
  return Math.log1p(frequency) / Math.log1p(maxFrequency);
}

export function packWordCloud(measured: Box[], width: number, gap: number) {
  const vertical = measured.map((box, index) => index % 3 === 1 && box.width > box.height && box.width < width);
  const boxes = measured.map((box, index) => vertical[index]
    ? { width: box.height, height: box.width } : box);
  if (!boxes.length) return { points: [], height: 0, vertical };
  const cells = new Map<string, Rectangle[]>();
  const points: Point[] = [];
  let radius = 0;
  let extent = 0;

  function cellKeys(rectangle: Rectangle) {
    const keys: string[] = [];
    for (let x = Math.floor(rectangle.left / cellSize); x <= Math.floor(rectangle.right / cellSize); x++) {
      for (let y = Math.floor(rectangle.top / cellSize); y <= Math.floor(rectangle.bottom / cellSize); y++) {
        keys.push(`${x}:${y}`);
      }
    }
    return keys;
  }

  function rectangleAt(point: Point, box: Box): Rectangle {
    const halfWidth = (box.width + gap) / 2;
    const halfHeight = (box.height + gap) / 2;
    return { left: point.x - halfWidth, right: point.x + halfWidth,
      top: point.y - halfHeight, bottom: point.y + halfHeight };
  }

  function fits(rectangle: Rectangle) {
    return !cellKeys(rectangle).some((key) => cells.get(key)?.some((other) =>
      rectangle.left < other.right && rectangle.right > other.left
      && rectangle.top < other.bottom && rectangle.bottom > other.top));
  }

  function place(point: Point, box: Box) {
    const rectangle = rectangleAt(point, box);
    for (const key of cellKeys(rectangle)) {
      const neighbours = cells.get(key);
      if (neighbours) neighbours.push(rectangle);
      else cells.set(key, [rectangle]);
    }
    points.push(point);
    extent = Math.max(extent, Math.abs(point.y) + box.height / 2);
  }

  place({ x: 0, y: 0 }, boxes[0]);
  for (const [index, box] of boxes.entries()) {
    if (!index) continue;
    const horizontalLimit = Math.max(0, (width - box.width) / 2);
    let position: Point | undefined;
    for (; !position; radius += radiusStep) {
      // On tall layouts, sample only the arcs that still fit across the cloud.
      const sweep = radius ? Math.asin(Math.min(1, horizontalLimit / radius)) : 0;
      for (let sample = 0; sample < samples; sample++) {
        const slot = (sample + index * 17) % samples;
        const side = slot % 2 ? -1 : 1;
        const angle = (2 * Math.floor(slot / 2) / (samples / 2 - 1) - 1) * sweep;
        const candidate = { x: radius * Math.sin(angle), y: side * radius * Math.cos(angle) };
        if (fits(rectangleAt(candidate, box))) {
          position = candidate;
          break;
        }
      }
      if (position) break;
    }
    place(position, box);
  }

  const height = Math.max(128, Math.ceil(2 * (extent + gap)));
  return { height, vertical, points: points.map(({ x, y }) => ({ x: x + width / 2, y: y + height / 2 })) };
}
