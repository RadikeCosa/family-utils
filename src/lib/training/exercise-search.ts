/** Search presentation only: Spanish ñ remains a distinct letter. */
export function normalizeExerciseSearch(value: string): string {
  return Array.from(value.normalize("NFC").toLocaleLowerCase("es-AR"), character =>
    character === "ñ" ? character : character.normalize("NFD").replace(/\p{M}/gu, ""),
  ).join("").trim();
}

export function matchesExerciseSearch(exercise: { name: string; description: string }, query: string): boolean {
  const normalized = normalizeExerciseSearch(query);
  return !normalized || normalizeExerciseSearch(exercise.name).includes(normalized) || normalizeExerciseSearch(exercise.description).includes(normalized);
}
