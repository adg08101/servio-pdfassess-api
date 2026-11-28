export interface ExerciseOptionalMetadata {
  title?: string;
  type?: string;
  description?: string;
  estimatedMinutes?: number;
  difficulty?: string;
  pdfPage?: number;
  printedPage?: number;
  maxScore?: number;
  requiresAudio?: boolean;
}

export interface ExerciseCatalogItem extends ExerciseOptionalMetadata {
  id: string;
  courseId: string;
  courseTitle: string;
  unit?: number;
  lesson?: number;
  exerciseNumber?: number;
  relativePath: string;
  contentUrl: string;
  assetBaseUrl: string;
}

export interface ExerciseLessonNode {
  lesson: number;
  lessonLabel: string;
  exercises: ExerciseCatalogItem[];
}

export interface ExerciseUnitNode {
  unit: number;
  unitLabel: string;
  lessons: ExerciseLessonNode[];
}

export interface ExerciseCourseNode {
  courseId: string;
  courseTitle: string;
  units: ExerciseUnitNode[];
}

export interface ExerciseCatalogStats {
  courseCount: number;
  unitCount: number;
  lessonCount: number;
  exerciseCount: number;
}

export interface ExerciseCatalogData {
  generatedAt: string;
  items: ExerciseCatalogItem[];
  courses: ExerciseCourseNode[];
  stats: ExerciseCatalogStats;
}
