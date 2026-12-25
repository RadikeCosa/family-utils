import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { reject } from "./request";
const secret = () => {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) reject(503, "Falta configurar la validación.");
  return value;
};
export const reviewHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
type Review = { family: string; member: string; file: string; state: string; context: string; expires: number };
export function signReview(value: Omit<Review, "expires">) {
  const data = Buffer.from(JSON.stringify({ ...value, expires: Date.now() + 900000 })).toString("base64url");
  return data + "." + createHmac("sha256", secret()).update(data).digest("hex");
}
export function checkReview(token: unknown, value: Omit<Review, "expires">) {
  if (typeof token !== "string" || token.length > 4000) reject(409, "Volvé a revisar la vista previa.");
  const [data, signature, extra] = token.split(".");
  const expected = Buffer.from(createHmac("sha256", secret()).update(data).digest("hex"));
  const actual = Buffer.from(signature ?? "");
  if (extra || actual.length !== expected.length || !timingSafeEqual(actual, expected)) reject(409, "Vista previa inválida.");
  let review: Review;
  try { review = JSON.parse(Buffer.from(data, "base64url").toString()); } catch { reject(409, "Vista previa inválida."); }
  if (review.expires < Date.now() || Object.entries(value).some(([key, val]) => review[key as keyof Review] !== val))
    reject(409, "Los datos cambiaron. Volvé a revisar la vista previa.");
}
