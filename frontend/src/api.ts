import type { ApiSuccess, CatalogStats, CourseNode, ExerciseItem } from './types';

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function fetchExercises(): Promise<ExerciseItem[]> {
  const payload = await getJson<ApiSuccess<{ items: ExerciseItem[] }>>('/api/v1/exercises');
  return payload.data.items;
}

export async function fetchCourses(): Promise<CourseNode[]> {
  const payload = await getJson<ApiSuccess<{ courses: CourseNode[] }>>('/api/v1/courses');
  return payload.data.courses;
}

export async function fetchStats(): Promise<CatalogStats> {
  const payload = await getJson<ApiSuccess<{ stats: CatalogStats }>>('/api/v1/exercises/stats');
  return payload.data.stats;
}

export async function refreshCatalog(): Promise<void> {
  const response = await fetch('/api/v1/exercises/refresh', {
    method: 'POST',
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Refresh failed');
  }
}
