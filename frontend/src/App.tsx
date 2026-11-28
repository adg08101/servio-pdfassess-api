import { useEffect, useMemo, useState } from 'react';

import { fetchCourses, fetchExercises, fetchStats, refreshCatalog } from './api';
import { loadProgress, saveProgress, type ProgressMap } from './progress';
import type { CatalogStats, CourseNode, ExerciseItem } from './types';

interface ProgressMessage {
  type: 'exercise:progress';
  payload?: {
    completion?: number;
    score?: number;
  };
}

export function App() {
  const [courses, setCourses] = useState<CourseNode[]>([]);
  const [exercises, setExercises] = useState<ExerciseItem[]>([]);
  const [stats, setStats] = useState<CatalogStats | null>(null);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selectedExercise = useMemo(
    () => exercises.find((exercise) => exercise.id === selectedExerciseId) ?? null,
    [exercises, selectedExerciseId],
  );

  const filteredExercises = useMemo(() => {
    if (!search.trim()) {
      return exercises;
    }
    const token = search.toLowerCase();
    return exercises.filter((exercise) =>
      `${exercise.title} ${exercise.description ?? ''}`.toLowerCase().includes(token),
    );
  }, [exercises, search]);

  async function loadData(): Promise<void> {
    setError(null);
    try {
      const [nextCourses, nextExercises, nextStats] = await Promise.all([
        fetchCourses(),
        fetchExercises(),
        fetchStats(),
      ]);
      setCourses(nextCourses);
      setExercises(nextExercises);
      setStats(nextStats);

      if (!selectedExerciseId && nextExercises.length > 0) {
        setSelectedExerciseId(nextExercises[0].id);
      }
    } catch {
      setError('Failed to load exercise catalog. Make sure you are authenticated.');
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    const listener = (event: MessageEvent<ProgressMessage>) => {
      if (event.data?.type !== 'exercise:progress' || !selectedExerciseId) {
        return;
      }

      const completion = Math.max(0, Math.min(100, event.data.payload?.completion ?? 0));
      const score = event.data.payload?.score;

      setProgress((previous) => {
        const next = {
          ...previous,
          [selectedExerciseId]: {
            completion,
            score,
            updatedAt: new Date().toISOString(),
          },
        };
        saveProgress(next);
        return next;
      });
    };

    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [selectedExerciseId]);

  async function handleRefresh(): Promise<void> {
    try {
      await refreshCatalog();
      await loadData();
    } catch {
      setError('Refresh failed. This action requires an admin session.');
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <h2>Courses</h2>
        {courses.map((course) => (
          <details key={course.courseId} open>
            <summary>{course.courseTitle}</summary>
            {course.units.map((unit) => (
              <div key={`${course.courseId}-${unit.unit}`} className="tree-indent">
                <strong>{unit.unitLabel}</strong>
                {unit.lessons.map((lesson) => (
                  <div key={`${course.courseId}-${unit.unit}-${lesson.lesson}`} className="tree-indent">
                    <span>{lesson.lessonLabel}</span>
                    {lesson.exercises.map((exercise) => (
                      <button
                        key={exercise.id}
                        className={exercise.id === selectedExerciseId ? 'active' : ''}
                        onClick={() => setSelectedExerciseId(exercise.id)}
                      >
                        {exercise.title}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </details>
        ))}
      </aside>

      <main className="content">
        <header className="toolbar">
          <h1>PDFAssess Exercise Library</h1>
          <div className="toolbar-actions">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search exercises"
            />
            <button onClick={() => void handleRefresh()}>Refresh</button>
          </div>
        </header>

        {stats ? (
          <section className="stats">
            <div>Courses: {stats.courseCount}</div>
            <div>Units: {stats.unitCount}</div>
            <div>Lessons: {stats.lessonCount}</div>
            <div>Exercises: {stats.exerciseCount}</div>
          </section>
        ) : null}

        {error ? <p className="error">{error}</p> : null}

        <section className="library">
          <h3>Exercises ({filteredExercises.length})</h3>
          <ul>
            {filteredExercises.map((exercise) => (
              <li key={exercise.id}>
                <button onClick={() => setSelectedExerciseId(exercise.id)}>{exercise.title}</button>
                <small>
                  {exercise.type ?? 'UNKNOWN'} · Progress: {progress[exercise.id]?.completion ?? 0}%
                </small>
              </li>
            ))}
          </ul>
        </section>

        <section className="viewer">
          <h3>{selectedExercise?.title ?? 'Select an exercise'}</h3>
          {selectedExercise ? (
            <iframe
              title={`exercise-${selectedExercise.id}`}
              src={selectedExercise.contentUrl}
              sandbox="allow-scripts allow-same-origin"
            />
          ) : (
            <p>No exercise selected.</p>
          )}
        </section>
      </main>
    </div>
  );
}