"use client";
import { useEffect } from "react";
import { watchTrainingIdentity } from "@/lib/training/drafts";
export default function TrainingIdentity({ scope }: { scope: string }) {
  useEffect(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith("family-training-workspace:") && key !== `family-training-workspace:${scope}`) localStorage.removeItem(key);
      }
    } catch {}
    return watchTrainingIdentity(scope);
  }, [scope]);
  return null;
}
