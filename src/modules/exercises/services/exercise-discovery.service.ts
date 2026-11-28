import fs from 'node:fs/promises';
import path from 'node:path';

import type {
  ExerciseCatalogData,
  ExerciseCatalogItem,
  ExerciseCourseNode,
} from '../domain/exercise.types';
import { getConfig } from '../../../config/env';
import { ApiError } from '../../../shared/errors/api-error';

interface CourseManifest {
  courseTitle?: string;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function humanizeSlug(value: string): string {
  return value
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function sanitizeIdPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseNumericSegment(segment: string, prefix: string): number | undefined {
  const match = new RegExp(`^${prefix}[-_ ]?(\\d+)$`, 'i').exec(segment);
  if (!match) {
    return undefined;
  }
  return Number.parseInt(match[1], 10);
}

function parseExerciseNumber(fileNameWithoutExtension: string): number | undefined {
  return parseNumericSegment(fileNameWithoutExtension, 'exercise');
}

function buildExerciseId(input: {
  courseId: string;
  unit?: number;
  lesson?: number;
  exerciseName: string;
}): string {
  const parts = [sanitizeIdPart(input.courseId)];

  if (input.unit !== undefined) {
    parts.push(`unit-${String(input.unit).padStart(2, '0')}`);
  }

  if (input.lesson !== undefined) {
    parts.push(`lesson-${String(input.lesson).padStart(2, '0')}`);
  }

  parts.push(sanitizeIdPart(input.exerciseName));
  return parts.join('-');
}

function sortExercises(items: ExerciseCatalogItem[]): ExerciseCatalogItem[] {
  return [...items].sort((left, right) => {
    if (left.courseId !== right.courseId) {
      return collator.compare(left.courseId, right.courseId);
    }

    if ((left.unit ?? Number.MAX_SAFE_INTEGER) !== (right.unit ?? Number.MAX_SAFE_INTEGER)) {
      return (left.unit ?? Number.MAX_SAFE_INTEGER) - (right.unit ?? Number.MAX_SAFE_INTEGER);
    }

    if ((left.lesson ?? Number.MAX_SAFE_INTEGER) !== (right.lesson ?? Number.MAX_SAFE_INTEGER)) {
      return (left.lesson ?? Number.MAX_SAFE_INTEGER) - (right.lesson ?? Number.MAX_SAFE_INTEGER);
    }

    if (
      (left.exerciseNumber ?? Number.MAX_SAFE_INTEGER) !==
      (right.exerciseNumber ?? Number.MAX_SAFE_INTEGER)
    ) {
      return (
        (left.exerciseNumber ?? Number.MAX_SAFE_INTEGER) -
        (right.exerciseNumber ?? Number.MAX_SAFE_INTEGER)
      );
    }

    return collator.compare(left.relativePath, right.relativePath);
  });
}

export class ExerciseDiscoveryService {
  private catalog: ExerciseCatalogData | null = null;

  public async initialize(): Promise<void> {
    this.catalog = await this.discoverCatalog();
  }

  public async refreshCatalog(): Promise<ExerciseCatalogData> {
    this.catalog = await this.discoverCatalog();
    return this.catalog;
  }

  public async getCatalog(): Promise<ExerciseCatalogData> {
    if (!this.catalog) {
      await this.initialize();
    }

    return this.catalog as ExerciseCatalogData;
  }

  public async getExerciseById(exerciseId: string): Promise<ExerciseCatalogItem> {
    const catalog = await this.getCatalog();
    const item = catalog.items.find((exercise) => exercise.id === exerciseId);
    if (!item) {
      throw new ApiError(404, 'EXERCISE_NOT_FOUND', `Exercise ${exerciseId} was not found`);
    }

    return item;
  }

  public async resolveContentPathForExercise(exerciseId: string): Promise<string> {
    const item = await this.getExerciseById(exerciseId);
    const containersRoot = await this.resolveContainersRoot();
    const absolutePath = path.resolve(containersRoot, item.relativePath);
    await this.assertPathWithinContainers(absolutePath, containersRoot);
    return absolutePath;
  }

  public async resolveAssetPathForExercise(
    exerciseId: string,
    assetRelativePath: string,
  ): Promise<string> {
    const exerciseContentPath = await this.resolveContentPathForExercise(exerciseId);
    const containersRoot = await this.resolveContainersRoot();
    const exerciseDirectory = path.dirname(exerciseContentPath);
    const absoluteAssetPath = path.resolve(exerciseDirectory, assetRelativePath);
    await this.assertPathWithinContainers(absoluteAssetPath, containersRoot);
    return absoluteAssetPath;
  }

  private async discoverCatalog(): Promise<ExerciseCatalogData> {
    const containersRoot = await this.resolveContainersRoot();
    const courseEntries = await fs.readdir(containersRoot, { withFileTypes: true });
    const items: ExerciseCatalogItem[] = [];

    for (const courseEntry of courseEntries) {
      if (!courseEntry.isDirectory()) {
        continue;
      }

      const courseId = courseEntry.name;
      const courseRoot = path.resolve(containersRoot, courseId);
      const manifest = await this.readCourseManifest(courseRoot);
      const discovered = await this.walkForExercises({
        courseId,
        courseTitle: manifest.courseTitle ?? humanizeSlug(courseId),
        courseRoot,
        containersRoot,
      });

      items.push(...discovered);
    }

    const sortedItems = sortExercises(items);
    this.assertNoDuplicateExerciseIds(sortedItems);

    const courses = this.buildCourseHierarchy(sortedItems);
    const stats = {
      courseCount: courses.length,
      unitCount: courses.reduce((total, course) => total + course.units.length, 0),
      lessonCount: courses.reduce(
        (total, course) => total + course.units.reduce((acc, unit) => acc + unit.lessons.length, 0),
        0,
      ),
      exerciseCount: sortedItems.length,
    };

    return {
      generatedAt: new Date().toISOString(),
      items: sortedItems,
      courses,
      stats,
    };
  }
  private async walkForExercises(input: {
    courseId: string;
    courseTitle: string;
    courseRoot: string;
    containersRoot: string;
  }): Promise<ExerciseCatalogItem[]> {
    const discovered: ExerciseCatalogItem[] = [];

    const recurse = async (directoryPath: string): Promise<void> => {
      const entries = await fs.readdir(directoryPath, { withFileTypes: true });

      for (const entry of entries) {
        const absolutePath = path.resolve(directoryPath, entry.name);
        await this.assertPathWithinContainers(absolutePath, input.containersRoot);

        if (entry.isDirectory()) {
          await recurse(absolutePath);
          continue;
        }

        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.html')) {
          continue;
        }

        const item = await this.buildExerciseCatalogItem({
          absolutePath,
          courseId: input.courseId,
          courseTitle: input.courseTitle,
          courseRoot: input.courseRoot,
          containersRoot: input.containersRoot,
        });
        discovered.push(item);
      }
    };

    await recurse(input.courseRoot);
    return discovered;
  }

  private async buildExerciseCatalogItem(input: {
    absolutePath: string;
    courseId: string;
    courseTitle: string;
    courseRoot: string;
    containersRoot: string;
  }): Promise<ExerciseCatalogItem> {
    const relativePath = path
      .relative(input.containersRoot, input.absolutePath)
      .split(path.sep)
      .join('/');
    const relativeToCourse = path.relative(input.courseRoot, input.absolutePath).split(path.sep);
    const fileName = relativeToCourse[relativeToCourse.length - 1];
    const fileNameWithoutExtension = fileName.replace(/\.html$/i, '');
    const parentSegments = relativeToCourse.slice(0, -1);

    const unitSegment = parentSegments.find((segment) => /^unit[-_ ]?\d+$/i.test(segment));
    const lessonSegment = parentSegments.find((segment) => /^lesson[-_ ]?\d+$/i.test(segment));

    const unit = unitSegment ? parseNumericSegment(unitSegment, 'unit') : undefined;
    const lesson = lessonSegment ? parseNumericSegment(lessonSegment, 'lesson') : undefined;
    const exerciseNumber = parseExerciseNumber(fileNameWithoutExtension);

    const htmlTitle = await this.extractHtmlTitle(input.absolutePath);
    const metadata = await this.readOptionalExerciseMetadata(input.absolutePath);

    const title =
      typeof metadata.title === 'string'
        ? metadata.title
        : (htmlTitle ?? humanizeSlug(fileNameWithoutExtension));
    const id = buildExerciseId({
      courseId: input.courseId,
      unit,
      lesson,
      exerciseName: fileNameWithoutExtension,
    });

    return {
      id,
      courseId: input.courseId,
      courseTitle: input.courseTitle,
      unit,
      lesson,
      exerciseNumber,
      title,
      type: typeof metadata.type === 'string' ? metadata.type : 'UNKNOWN',
      description: typeof metadata.description === 'string' ? metadata.description : undefined,
      estimatedMinutes:
        typeof metadata.estimatedMinutes === 'number' ? metadata.estimatedMinutes : undefined,
      difficulty: typeof metadata.difficulty === 'string' ? metadata.difficulty : undefined,
      pdfPage: typeof metadata.pdfPage === 'number' ? metadata.pdfPage : undefined,
      printedPage: typeof metadata.printedPage === 'number' ? metadata.printedPage : undefined,
      maxScore: typeof metadata.maxScore === 'number' ? metadata.maxScore : undefined,
      requiresAudio:
        typeof metadata.requiresAudio === 'boolean' ? metadata.requiresAudio : undefined,
      relativePath,
      contentUrl: `/api/v1/exercises/${id}/content`,
      assetBaseUrl: `/api/v1/exercises/${id}/assets`,
    };
  }

  private buildCourseHierarchy(items: ExerciseCatalogItem[]): ExerciseCourseNode[] {
    const courseMap = new Map<string, ExerciseCourseNode>();

    for (const item of items) {
      const existing = courseMap.get(item.courseId);
      const courseNode =
        existing ??
        ({
          courseId: item.courseId,
          courseTitle: item.courseTitle,
          units: [],
        } as ExerciseCourseNode);

      if (!existing) {
        courseMap.set(item.courseId, courseNode);
      }

      const unitValue = item.unit ?? 0;
      let unitNode = courseNode.units.find((unitNodeItem) => unitNodeItem.unit === unitValue);
      if (!unitNode) {
        unitNode = {
          unit: unitValue,
          unitLabel: unitValue === 0 ? 'Uncategorized Unit' : `Unit ${unitValue}`,
          lessons: [],
        };
        courseNode.units.push(unitNode);
      }

      const lessonValue = item.lesson ?? 0;
      let lessonNode = unitNode.lessons.find(
        (lessonNodeItem) => lessonNodeItem.lesson === lessonValue,
      );
      if (!lessonNode) {
        lessonNode = {
          lesson: lessonValue,
          lessonLabel: lessonValue === 0 ? 'Uncategorized Lesson' : `Lesson ${lessonValue}`,
          exercises: [],
        };
        unitNode.lessons.push(lessonNode);
      }

      lessonNode.exercises.push(item);
    }

    const courses = [...courseMap.values()].sort((left, right) =>
      collator.compare(left.courseTitle, right.courseTitle),
    );

    for (const course of courses) {
      course.units.sort((left, right) => left.unit - right.unit);
      for (const unit of course.units) {
        unit.lessons.sort((left, right) => left.lesson - right.lesson);
        for (const lesson of unit.lessons) {
          lesson.exercises = sortExercises(lesson.exercises);
        }
      }
    }

    return courses;
  }

  private assertNoDuplicateExerciseIds(items: ExerciseCatalogItem[]): void {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.id)) {
        throw new ApiError(
          409,
          'DUPLICATE_EXERCISE_ID',
          `Duplicate exercise identifier detected: ${item.id}`,
        );
      }
      seen.add(item.id);
    }
  }

  private async resolveContainersRoot(): Promise<string> {
    const config = getConfig();
    const absolutePath = path.resolve(config.EXERCISE_CONTAINERS_PATH);

    try {
      const stat = await fs.stat(absolutePath);
      if (!stat.isDirectory()) {
        throw new ApiError(
          500,
          'EXERCISE_CONTAINERS_INVALID',
          'Configured containers path is not a directory',
        );
      }
    } catch {
      throw new ApiError(
        500,
        'EXERCISE_CONTAINERS_UNAVAILABLE',
        `Exercise containers directory is unavailable: ${absolutePath}`,
      );
    }

    return fs.realpath(absolutePath);
  }

  private async assertPathWithinContainers(
    absolutePath: string,
    containersRoot: string,
  ): Promise<void> {
    const realContainersRoot = await fs.realpath(containersRoot);
    const realPath = await fs.realpath(path.resolve(absolutePath)).catch(async () => {
      const parent = path.dirname(path.resolve(absolutePath));
      const realParent = await fs.realpath(parent);
      return path.resolve(realParent, path.basename(absolutePath));
    });

    const normalizedRoot = realContainersRoot.endsWith(path.sep)
      ? realContainersRoot
      : `${realContainersRoot}${path.sep}`;

    if (realPath !== realContainersRoot && !realPath.startsWith(normalizedRoot)) {
      throw new ApiError(
        400,
        'INVALID_EXERCISE_PATH',
        'Path traversal outside containers directory is not allowed',
      );
    }
  }

  private async extractHtmlTitle(absolutePath: string): Promise<string | undefined> {
    const html = await fs.readFile(absolutePath, 'utf8');
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    if (!titleMatch?.[1]) {
      return undefined;
    }
    return titleMatch[1].trim();
  }

  private async readOptionalExerciseMetadata(
    absoluteHtmlPath: string,
  ): Promise<Record<string, unknown>> {
    const directory = path.dirname(absoluteHtmlPath);
    const fileBaseName = path.basename(absoluteHtmlPath, '.html');
    const metadataCandidates = [
      path.resolve(directory, `${fileBaseName}.meta.json`),
      path.resolve(directory, `${fileBaseName}.json`),
      path.resolve(directory, 'metadata.json'),
    ];

    for (const candidatePath of metadataCandidates) {
      try {
        const raw = await fs.readFile(candidatePath, 'utf8');
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        continue;
      }
    }

    return {};
  }

  private async readCourseManifest(courseRoot: string): Promise<CourseManifest> {
    const manifestPath = path.resolve(courseRoot, 'manifest.json');
    try {
      const raw = await fs.readFile(manifestPath, 'utf8');
      return JSON.parse(raw) as CourseManifest;
    } catch {
      return {};
    }
  }
}
