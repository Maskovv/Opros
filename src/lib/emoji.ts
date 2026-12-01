import { RATING_EMOJI_THRESHOLDS } from "../config/test-flow";

export function getEmoji(value: number, scale: 5 | 10): string | null {
  if (!Number.isInteger(value) || value < 1 || value > scale) return null;
  const [low, middle] = RATING_EMOJI_THRESHOLDS[scale];
  if (value <= low) return "😭";
  return value <= middle ? "😊" : "😁";
}
