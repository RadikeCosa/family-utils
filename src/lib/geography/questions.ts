// Server-side question construction and grading. Never import into client components.
import { randomInt, randomUUID } from "node:crypto";
import { countries } from "./content.ts";
import type { GeographyAttempt, GeographyMode, GeographyQuestion } from "./types.ts";

export type StoredQuestion = GeographyQuestion & {
  countryId: string;
  correctOptionId: string;
  explanation: string;
};
export type AttemptData = {
  id: string; mode: GeographyMode; status: "active" | "completed";
  content_version: string; version: number; questions: StoredQuestion[];
  answers: Record<string, string>; score: number | null;
};

function shuffled<T>(items: readonly T[], random: (max: number) => number) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function makeQuestions(random: (max: number) => number = randomInt): StoredQuestion[] {
  return shuffled(countries.flatMap(country => (["flag", "capital"] as const).map(kind => {
    const correct = kind === "flag" ? country.name : country.capital;
    const distractors = shuffled(countries.filter(c => c.id !== country.id), random).slice(0, 3);
    const choices = shuffled([correct, ...distractors.map(c => kind === "flag" ? c.name : c.capital)], random)
      .map(label => ({ id: randomUUID(), label }));
    return {
      id: randomUUID(), kind, countryId: country.id,
      prompt: kind === "flag" ? "¿A qué país pertenece esta bandera?" : country.id === "bo" ? "¿Cuál es la capital de Bolivia según su Constitución?" : `¿Cuál es la capital de ${country.name}?`,
      image: kind === "flag"
        ? { src: country.flag, alt: country.flagDescription }
        : { src: `/geografia/maps/${country.id}.svg`, alt: `Mapa de ${country.name}. Un punto señala la capital, sin nombrarla. ${country.capitalLocation} El norte está arriba.` },
      options: choices, correctOptionId: choices.find(c => c.label === correct)!.id,
      explanation: kind === "flag" ? `Es la bandera de ${country.name}.` : `${country.capital} es la capital${country.id === "bo" ? " constitucional" : ""} de ${country.name}.${country.id === "bo" ? " La Paz es la sede del Gobierno." : ""}`,
    };
  })), random);
}

export function evaluate(questions: StoredQuestion[], answers: Record<string, string>) {
  return questions.filter(question => answers[question.id] === question.correctOptionId).length;
}

export function publicAttempt(row: AttemptData): GeographyAttempt {
  const completed = row.status === "completed";
  return {
    id: row.id, mode: row.mode, status: row.status, contentVersion: row.content_version, version: row.version,
    answers: row.answers,
    score: completed ? row.score : null,
    passed: completed && row.mode === "exam" ? row.score === 24 : null,
    questions: row.questions.map(question => {
      const showFeedback = completed || row.mode === "practice" && !!row.answers[question.id];
      return {
        id: question.id, kind: question.kind, prompt: question.prompt, image: question.image, options: question.options,
        ...(showFeedback ? { feedback: { correct: row.answers[question.id] === question.correctOptionId, correctOptionId: question.correctOptionId, explanation: question.explanation } } : {}),
      };
    }),
  };
}
