import { MEAL_LABELS, MEAL_TYPES, type MealType } from "./rules.ts";
import type { ShareMessage } from "../sharing/text.ts";

type ShareMeal = {
  date: string; mealType: MealType; readOnly: boolean;
  plan: { menus: readonly { selection: { title: string } | null }[] };
};

export function menuDayMessage(date: string, meals: readonly ShareMeal[]): ShareMessage | null {
  const lines: string[] = [];
  for (const type of MEAL_TYPES) {
    const meal = meals.find(meal => meal.date === date && meal.mealType === type);
    if (!meal || meal.readOnly) continue;
    const dishes = meal.plan.menus.map(menu => menu.selection?.title.trim() ?? "").filter(Boolean);
    if (dishes.length === 1) lines.push(`${MEAL_LABELS[type]}: ${dishes[0]}`);
    else if (dishes.length > 1) lines.push(`${MEAL_LABELS[type]}:\n${dishes.map((dish, i) => `Menú ${i + 1}: ${dish}`).join("\n")}`);
  }
  if (!lines.length) return null;
  const label = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires", weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date(`${date}T12:00:00-03:00`));
  const title = `Menú del ${label}`;
  return { title, text: [title, ...lines].join("\n") };
}
