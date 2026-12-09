import { expect, test } from "vitest";
import { cloudWordWeight, packWordCloud } from "./word-cloud-layout";

test("scales frequency with the specified logarithmic formula", () => {
  expect(cloudWordWeight(1, 10)).toBeCloseTo(Math.log(2) / Math.log(11));
  expect(cloudWordWeight(5, 10)).toBeCloseTo(Math.log(6) / Math.log(11));
  expect(cloudWordWeight(10, 10)).toBe(1);
  expect(cloudWordWeight(2, 2)).toBe(cloudWordWeight(1, 1));
});

test("keeps every box in one layout, ordered outward from the most frequent box", () => {
  const width = 320;
  const gap = 8;
  const measured = Array.from({ length: 75 }, (_, index) => ({
    width: index === 4 ? width : 50 + (index * 17) % 120,
    height: index % 4 === 0 ? 50 : 24,
  }));
  const { height, points, vertical } = packWordCloud(measured, width, gap);
  const boxes = measured.map((box, index) => vertical[index]
    ? { width: box.height, height: box.width } : box);
  expect(vertical).toHaveLength(boxes.length);
  expect(vertical[0]).toBe(false);
  expect(vertical[1]).toBe(true);
  expect(vertical[4]).toBe(false);
  expect(points).toHaveLength(boxes.length);
  expect(points[0]).toEqual({ x: width / 2, y: height / 2 });
  let previousDistance = 0;
  points.forEach(({ x, y }, index) => {
    const box = boxes[index];
    const distance = Math.hypot(x - width / 2, y - height / 2);
    expect(distance + 0.001).toBeGreaterThanOrEqual(previousDistance);
    previousDistance = distance;
    expect(x - box.width / 2).toBeGreaterThanOrEqual(-0.001);
    expect(x + box.width / 2).toBeLessThanOrEqual(width + 0.001);
    expect(y - box.height / 2).toBeGreaterThanOrEqual(0);
    expect(y + box.height / 2).toBeLessThanOrEqual(height);
    for (let other = 0; other < index; other++) {
      expect(Math.abs(points[other].x - x) + 0.001 >= (boxes[other].width + box.width) / 2 + gap
        || Math.abs(points[other].y - y) + 0.001 >= (boxes[other].height + box.height) / 2 + gap).toBe(true);
    }
  });
});
