import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  CanActivateFn,
  Router,
  RouterStateSnapshot,
  UrlTree,
  convertToParamMap,
} from '@angular/router';
import { AcademyStructureEditor } from './academy-structure-editor';
import { ACADEMY_ADMIN_ROUTES } from './academy.routes';
import { AcademyService } from './academy.service';
import { AcademyCourse } from './academy.models';

function source(): AcademyCourse {
  return {
    id: 'course-one',
    title: 'Safeguarding',
    code: 'SAFE-001',
    description: 'Report concerns',
    category: 'Mandatory',
    mandatory: true,
    cpdHours: 1,
    passMark: 80,
    validityMonths: 12,
    status: 'Draft',
    sample: false,
    thumbnailId: '',
    modules: [
      { id: 'm-one', title: 'Introduction' },
      { id: 'm-two', title: 'Reporting' },
    ],
    lessons: [
      {
        id: 'l-one',
        moduleId: 'm-one',
        moduleTitle: 'Introduction',
        title: 'Recognise a concern',
        minutes: 5,
        type: 'Reading',
        content: 'Recognise the signs.',
        transcript: '',
        videoId: '',
        thumbnailId: '',
        captionId: '',
        handoutIds: [],
      },
    ],
    version: 1,
    updatedAt: '2026-11-12T10:00:00Z',
  };
}

describe('Academy module and lesson workflow', () => {
  let current: AcademyCourse;
  const failure = signal('');
  const saving = signal(false),
    allowed = signal(true),
    questions = signal<{ lessonId: string; courseId: string }[]>([]);
  let persist: ReturnType<typeof vi.fn>, navigate: ReturnType<typeof vi.fn>;
  const detail = vi.fn();
  const createUrlTree = vi.fn();
  let page: AcademyStructureEditor;
  beforeEach(() => {
    current = source();
    saving.set(false);
    failure.set('');
    allowed.set(true);
    questions.set([]);
    detail.mockReset().mockResolvedValue(undefined);
    createUrlTree.mockReset().mockReturnValue(new UrlTree());
    persist = vi.fn().mockImplementation(async (candidate: AcademyCourse) => {
      current = structuredClone({
        ...candidate,
        version: current.version + 1,
        updatedAt: '2026-11-12T11:00:00Z',
      });
      return null;
    });
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AcademyService,
          useValue: {
            store: { companyId: () => 'company-one' },
            api: { available: allowed, saving, error: failure, detail, load: async () => {} },
            course: (id: string) => (id === current.id ? current : undefined),
            editableQuestions: questions,
            policyFor: () => ({
              maxAttempts: 3,
              retakeWaitHours: 24,
              timeLimitMinutes: 30,
              showFeedback: true,
            }),
            persistCourse: persist,
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ courseId: 'course-one' }) } },
        },
        { provide: Router, useValue: { navigate, createUrlTree } },
      ],
    });
    page = TestBed.runInInjectionContext(() => new AcademyStructureEditor());
  });
  it('saves a queued video with the existing lesson text and required handouts', async () => {
    const course = page['course']!;
    const lesson = course.lessons[0];
    lesson.handoutIds = ['guide'];
    lesson.requireResourceAck = true;
    const video = {
      ...lesson,
      id: 'upload',
      videoId: 'film',
      captionId: 'cc',
      transcript: 'Speech',
      handoutIds: [],
    };
    course.pendingLessons = [video];
    page['attachVideo'](video, lesson.id);
    await page['save']();
    expect(current.pendingLessons).toEqual([]);
    expect(current.lessons).toEqual([
      {
        ...source().lessons[0],
        type: 'Video',
        videoId: 'film',
        captionId: 'cc',
        transcript: 'Speech',
        handoutIds: ['guide'],
        requireResourceAck: true,
      },
    ]);
  });
  it('keeps a second video queued when the lesson already has one', () => {
    const course = page['course']!;
    const lesson = course.lessons[0];
    lesson.videoId = 'original';
    const video = { ...lesson, id: 'upload', videoId: 'second' };
    course.pendingLessons = [video];
    page['attachVideo'](video, lesson.id);
    expect(lesson.videoId).toBe('original');
    expect(course.pendingLessons).toEqual([video]);
  });
  it('renames modules and moves lessons using stable lesson identities', () => {
    page['openModule'](page['modules']()[0]);
    page['form'].title = 'Recognising concerns';
    page['submitEditor']();
    expect(page['course']!.lessons[0].moduleTitle).toBe('Recognising concerns');
    page['drop']({
      item: { data: 'l-one' },
      container: { data: 'm-two' },
      currentIndex: 0,
    } as never);
    expect(page['course']!.lessons[0]).toMatchObject({
      id: 'l-one',
      moduleId: 'm-two',
      moduleTitle: 'Reporting',
    });
    page['removeModule'](page['modules']()[0]);
    expect(page['modules']().map((m) => m.id)).toEqual(['m-two']);
  });
  it('prevents invalid prerequisite ordering and deletion of linked lessons', () => {
    page['course']!.modules![1].prerequisiteModuleIds = ['m-one'];
    page['moveModule'](page['modules']()[1], -1);
    expect(page['modules']().map((m) => m.id)).toEqual(['m-one', 'm-two']);
    expect(page['error']()).toContain('prerequisite');
    questions.set([{ courseId: 'course-one', lessonId: 'l-one' }]);
    page['removeLesson'](page['course']!.lessons[0]);
    expect(page['course']!.lessons).toHaveLength(1);
    expect(page['error']()).toContain('assessment question links');
  });
  it('waits for persistence before advancing to the question bank', async () => {
    page['course']!.lessons[0].title = 'Updated lesson';
    let finish!: () => void;
    const pending = new Promise<void>((done) => (finish = done));
    persist.mockImplementationOnce(async (candidate: AcademyCourse) => {
      await pending;
      current = structuredClone({ ...candidate, version: 2, updatedAt: '2026-11-12T11:00:00Z' });
      return null;
    });
    const continuation = page['continue']();
    expect(navigate).not.toHaveBeenCalled();
    finish();
    await continuation;
    expect(navigate).toHaveBeenCalledWith(['/manage/learning/questions'], {
      queryParams: { course: 'course-one' },
    });
    expect(page['course']!.version).toBe(2);
    expect(page.canLeave()).toBe(true);
  });
  it('keeps the author on Modules & Lessons when the course has no lesson', async () => {
    page['course']!.lessons = [];
    await page['continue']();
    await page['continue'](true);
    expect(persist).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(page['error']()).toContain('Add a lesson to a module');
  });
  it('saves edited lessons before opening a new question for that course', async () => {
    page['course']!.lessons[0].title = 'Updated lesson';
    await page['continue'](true);
    expect(current.lessons[0].title).toBe('Updated lesson');
    expect(navigate).toHaveBeenCalledWith(['/manage/learning/questions/new'], {
      queryParams: { course: 'course-one' },
    });
  });
  it.each(['questions', 'questions/new'])('checks saved lessons before opening %s directly', async (path) => {
    const route = ACADEMY_ADMIN_ROUTES.find((item) => item.path === path)!;
    const guard = route.canActivate![1] as CanActivateFn;
    const activate = () =>
      TestBed.runInInjectionContext(() =>
        guard(
          {
            routeConfig: route,
            paramMap: convertToParamMap({}),
            queryParamMap: convertToParamMap({ course: current.id }),
          } as ActivatedRouteSnapshot,
          {} as RouterStateSnapshot,
        ),
      );
    expect(await activate()).toBe(true);
    detail.mockImplementationOnce(async () => {
      current.lessons = [];
    });
    expect(await activate()).toBeInstanceOf(UrlTree);
    expect(createUrlTree).toHaveBeenCalledWith(['/manage/learning/structure', current.id]);
  });
  it('retains edits and stays on the editor when the server rejects a save', async () => {
    page['course']!.title = 'Unsaved changes';
    persist.mockResolvedValueOnce('This course changed. Reload before saving.');
    await page['continue']();
    expect(navigate).not.toHaveBeenCalled();
    expect(page['course']!.title).toBe('Unsaved changes');
    expect(page['error']()).toContain('Reload');
  });
  it('keeps navigation blocked during a save and allows leaving after access revocation', () => {
    saving.set(true);
    expect(page.canLeave()).toBe(false);
    allowed.set(false);
    expect(page.canLeave()).toBe(true);
  });
  it('hides authoring immediately when the server denies access', () => {
    failure.set('Access revoked');
    expect(page['canEdit']()).toBe(false);
    expect(page.canLeave()).toBe(true);
  });
});
