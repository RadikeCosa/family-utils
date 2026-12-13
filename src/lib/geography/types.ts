export type GeographyMode = "practice" | "exam";
export type GeographyOption = { id: string; label: string };
export type GeographyQuestion = {
  id: string;
  kind: "flag" | "capital";
  prompt: string;
  image: { src: string; alt: string };
  options: GeographyOption[];
};
export type GeographyFeedback = { correct: boolean; correctOptionId: string; explanation: string };
export type GeographyAttempt = {
  id: string;
  mode: GeographyMode;
  status: "active" | "completed";
  contentVersion: string;
  version: number;
  questions: (GeographyQuestion & { feedback?: GeographyFeedback })[];
  answers: Record<string, string>;
  score: number | null;
  passed: boolean | null;
};
export type GeographyProgress = {
  practice: GeographyAttempt | null;
  exam: GeographyAttempt | null;
  latestPractice: GeographyAttempt | null;
  latestExam: GeographyAttempt | null;
  approved: boolean;
};

export type GeographyFamilyBoard = {
  members: { id: string; name: string; state: "not-started" | "in-progress" | "approved" }[];
  allApproved: boolean;
};
