const STORAGE_KEY = 'pdfassess.exercise.progress';

export interface ExerciseProgress {
  completion: number;
  score?: number;
  updatedAt: string;
}

export type ProgressMap = Record<string, ExerciseProgress>;

export function loadProgress(): ProgressMap {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw) as ProgressMap;
  } catch {
    return {};
  }
}

export function saveProgress(progress: ProgressMap): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}
