export interface ExerciseItem {
  id: string;
  courseId: string;
  courseTitle: string;
  unit?: number;
  lesson?: number;
  exerciseNumber?: number;
  title: string;
  type?: string;
  description?: string;
  estimatedMinutes?: number;
  difficulty?: string;
  contentUrl: string;
}

export interface LessonNode {
  lesson: number;
  lessonLabel: string;
  exercises: ExerciseItem[];
}

export interface UnitNode {
  unit: number;
  unitLabel: string;
  lessons: LessonNode[];
}

export interface CourseNode {
  courseId: string;
  courseTitle: string;
  units: UnitNode[];
}

export interface CatalogStats {
  courseCount: number;
  unitCount: number;
  lessonCount: number;
  exerciseCount: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}
