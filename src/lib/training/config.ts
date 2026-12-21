// Server entrypoints only. Disabled until migration, backup and release checks pass.
export function trainingEnabled() { return process.env.TRAINING_ENABLED === "true"; }
export function optionalTrainingMetricsEnabled() { return process.env.TRAINING_OPTIONAL_METRICS_ENABLED === "true"; }
export function optionalTrainingMetricsFormEnabled() { return process.env.TRAINING_OPTIONAL_METRICS_FORM_ENABLED === "true"; }
export function trainingDiaryEnabled() { return process.env.TRAINING_DIARY_ENABLED === "true"; }

export function trainingActivityFormEnabled() { return trainingDiaryEnabled() && process.env.TRAINING_ACTIVITY_FORM_ENABLED === "true"; }
// The timer may run read-only after the diary transition; writes remain guarded by trainingDiaryEnabled().
export function trainingHiitEnabled() { return process.env.TRAINING_HIIT_ENABLED === "true"; }
// Enable only after the additive v2 library migration and verification.
export function trainingRoutineLibraryEnabled() { return process.env.TRAINING_ROUTINE_LIBRARY_ENABLED === "true"; }

export function trainingRoutineEditorEnabled() { return process.env.TRAINING_ROUTINE_EDITOR_ENABLED === "true"; }

// Enable only after the additive TimerNode storage migration has been verified.
export function trainingTimerNodeStorageEnabled() {
  return trainingEnabled() && trainingHiitEnabled() && process.env.TRAINING_TIMER_NODE_STORAGE_ENABLED === "true";
}

export function trainingTimerDiaryEnabled() {
  return trainingTimerNodeStorageEnabled() && trainingDiaryEnabled() && process.env.TRAINING_TIMER_DIARY_ENABLED === "true";
}
