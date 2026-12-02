import { expect, test } from "vitest";
import { getEmoji } from "./emoji";

test("mapsScaleBoundariesToEmoji", () => {
  expect([0, 1, 2, 3, 4, 5, 6].map((value) => getEmoji(value, 5))).toEqual([null, "😭", "😭", "😊", "😁", "😁", null]);
  expect([1, 4, 5, 7, 8, 10, 11, 4.5].map((value) => getEmoji(value, 10)))
    .toEqual(["😭", "😭", "😊", "😊", "😁", "😁", null, null]);
});
