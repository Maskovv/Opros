import { DEMO_RESULTS_ID } from "../config/results";
import { resultsText } from "../content/results";
import { summarizeQuestion } from "../lib/result-distribution";
import type { FinishedResults } from "../types/results";

const fixture = resultsText.fixture;
const frequencies = [11, 8, 6, 5, 4, 3, 2];

export const demoResults: FinishedResults = {
  id: DEMO_RESULTS_ID,
  title: resultsText.demoTitle,
  status: "finished",
  demo: true,
  submitted: 17,
  showWordCloud: true,
  words: fixture.words.map((word, index) => ({ word, count: frequencies[index] })),
  codes: [],
  blocks: [
    { id: "demo-rating", questions: [
      summarizeQuestion({ id: "rating", text: fixture.rating, type: "rating", scale: 5 }, [1, 2, 4, 6, 3], 1, 16),
      summarizeQuestion({ id: "open", text: fixture.open, type: "open" }, [12, 5], 5, 12),
    ] },
    { id: "demo-follow-up", questions: [
      summarizeQuestion({ id: "return", text: fixture.consent, type: "yes_no",
        allowOther: false, allowExplanation: false }, [13, 3], 1, 16),
    ] },
  ],
};
