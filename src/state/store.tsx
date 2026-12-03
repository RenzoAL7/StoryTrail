import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CONFLICT_AUTHOR, CONFLICT_REPLY, createSeed } from '../data/seed';
import { THEME_OPTIONS } from '../lib/theme';
import type { ThemePreference } from '../lib/theme';
import { chapterHref, chapterPathChoices, forkKey, newQrCode, uid } from '../lib/utils';
import type { Activity, AppState, Chapter, ChapterKind, Genre, LatLng, ScanSetup, StoryNode, VisitMode } from '../types';

// Bumped from v1: data saved by older builds had a different shape and blanked the app.
const STORAGE_KEY = 'storytrail.v2';

const ARRAY_KEYS = ['users', 'stories', 'nodes', 'chapters', 'activity', 'liked', 'favorites', 'conflictDone'] as const;
const OBJECT_KEYS = ['drafts', 'choices', 'progress', 'visitModes'] as const;

/** Accepts saved data only if it has the expected shape; fills missing fields from the seed. */
function restore(saved: unknown): AppState | null {
  if (!saved || typeof saved !== 'object') return null;
  const s = saved as Partial<AppState>;
  if (!Array.isArray(s.nodes) || s.nodes.length === 0 || !Array.isArray(s.stories) || !Array.isArray(s.chapters)) return null;
  const seed = createSeed();
  const merged = { ...seed, ...s } as AppState;
  for (const key of ARRAY_KEYS) if (!Array.isArray(merged[key])) (merged as unknown as Record<string, unknown>)[key] = seed[key];
  for (const key of OBJECT_KEYS) {
    const value = merged[key];
    if (!value || typeof value !== 'object' || Array.isArray(value)) (merged as unknown as Record<string, unknown>)[key] = seed[key];
  }
  if (!merged.users.some((u) => u.id === 'me')) merged.users = seed.users;
  merged.activity = merged.activity.map((item) => {
    const current = seed.activity.find((example) => example.id === item.id);
    return current ? { ...item, href: current.href } : item;
  });
  if (!merged.scan || typeof merged.scan !== 'object' || !['correcto', 'danado', 'ajeno'].includes(merged.scan.outcome)) {
    merged.scan = seed.scan;
  }
  merged.hints = merged.hints === true;
  merged.traffic = merged.traffic !== false;
  if (!THEME_OPTIONS.some((o) => o.value === merged.theme)) merged.theme = 'day';
  return merged;
}

function load(): AppState {
  try {
    localStorage.removeItem('storytrail.v1');
    const raw = localStorage.getItem(STORAGE_KEY);
    const restored = raw ? restore(JSON.parse(raw)) : null;
    if (restored) return restored;
  } catch {
    // Storage can be blocked or corrupted; the prototype still runs from the seed.
  }
  return createSeed();
}

export interface Toast {
  id: string;
  message: string;
  tone: 'ok' | 'error';
  actionLabel?: string;
  action?: () => void;
}

export interface NewStop extends LatLng {
  place: string;
  title: string;
  body?: string;
}

interface PublishInput {
  nodeId: string;
  parentId: string | null;
  kind: ChapterKind;
  body: string;
  photo?: string;
}

function createNode(storyId: string, order: number, stop: NewStop): StoryNode {
  return {
    id: uid('n'),
    storyId,
    order,
    title: stop.title,
    place: stop.place,
    district: '',
    lat: stop.lat,
    lng: stop.lng,
    qr: newQrCode(),
  };
}

function firstChapter(nodeId: string, body: string, offline: boolean): Chapter {
  return {
    id: uid('c'),
    nodeId,
    parentId: null,
    authorId: 'me',
    kind: 'capitulo',
    body,
    createdAt: Date.now(),
    likes: 0,
    pending: offline || undefined,
  };
}

function useStoreValue() {
  const [state, setState] = useState<AppState>(load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const stateRef = useRef(state);
  stateRef.current = state;

  useLayoutEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, options?: Partial<Pick<Toast, 'tone' | 'actionLabel' | 'action'>>) => {
      const id = uid('t');
      setToasts((list) => [...list.slice(-1), { id, message, tone: 'ok', ...options }]);
      window.setTimeout(() => dismissToast(id), options?.action ? 7000 : 4000);
    },
    [dismissToast],
  );

  const actions = useMemo(() => {
    const addActivity = (text: string, href: string) => {
      const item: Activity = { id: uid('a'), text, href, createdAt: Date.now(), read: false };
      setState((s) => ({ ...s, activity: [item, ...s.activity] }));
    };

    return {
      publishChapter(input: PublishInput): Chapter {
        const offline = stateRef.current.offline;
        const created: Chapter = {
          id: uid('c'),
          authorId: 'me',
          createdAt: Date.now(),
          likes: 0,
          pending: offline || undefined,
          ...input,
        };
        setState((s) => {
          const drafts = { ...s.drafts };
          // A photo does not use the text draft, so publishing one must not discard it.
          if (input.kind === 'capitulo') delete drafts[input.nodeId];
          const parentChoices = input.parentId ? chapterPathChoices(s.chapters, input.nodeId, input.parentId) : {};
          return {
            ...s,
            drafts,
            chapters: [...s.chapters, created],
            choices: { ...s.choices, ...parentChoices, [forkKey(input.nodeId, input.parentId)]: created.id },
          };
        });
        if (!offline) {
          const node = stateRef.current.nodes.find((n) => n.id === input.nodeId);
          window.setTimeout(() => {
            // Skip the notice if the user undid the publication meanwhile.
            if (!stateRef.current.chapters.some((c) => c.id === created.id)) return;
            addActivity(`Mara Quispe leyó tu aporte en «${node?.place ?? 'este lugar'}».`, chapterHref(input.nodeId, created.id));
          }, 9000);
        }
        return created;
      },
      removeChapter(id: string) {
        setState((s) => ({ ...s, chapters: s.chapters.filter((c) => c.id !== id) }));
      },
      /** Simulates another author publishing on the same point while the user writes. */
      injectConflict(nodeId: string, parentId: string | null): Chapter {
        const theirs: Chapter = {
          id: uid('c'),
          nodeId,
          parentId,
          authorId: CONFLICT_AUTHOR,
          kind: 'capitulo',
          body: CONFLICT_REPLY,
          createdAt: Date.now(),
          likes: 0,
        };
        setState((s) => ({
          ...s,
          chapters: [...s.chapters, theirs],
          conflictDone: [...s.conflictDone, nodeId],
        }));
        return theirs;
      },
      setChoice(key: string, chapterId: string) {
        setState((s) => ({ ...s, choices: { ...s.choices, [key]: chapterId } }));
      },
      selectChapter(nodeId: string, chapterId: string) {
        setState((s) => {
          const choices = chapterPathChoices(s.chapters, nodeId, chapterId);
          if (Object.entries(choices).every(([key, id]) => s.choices[key] === id)) return s;
          return { ...s, choices: { ...s.choices, ...choices } };
        });
      },
      toggleLike(chapterId: string) {
        setState((s) => {
          const liked = s.liked.includes(chapterId);
          return {
            ...s,
            liked: liked ? s.liked.filter((id) => id !== chapterId) : [...s.liked, chapterId],
            chapters: s.chapters.map((c) =>
              c.id === chapterId ? { ...c, likes: c.likes + (liked ? -1 : 1) } : c,
            ),
          };
        });
      },
      saveDraft(nodeId: string, body: string, parentId: string | null) {
        setState((s) => {
          const drafts = { ...s.drafts };
          if (body.trim()) drafts[nodeId] = { body, parentId, updatedAt: Date.now() };
          else delete drafts[nodeId];
          return { ...s, drafts };
        });
      },
      createStory(input: { title: string; genre: Genre; stops: NewStop[]; firstBody: string }): string {
        const storyId = uid('s');
        const nodes = input.stops.map((stop, order) => createNode(storyId, order, stop));
        const chapter = firstChapter(nodes[0].id, input.firstBody, stateRef.current.offline);
        setState((s) => ({
          ...s,
          stories: [...s.stories, { id: storyId, title: input.title, genre: input.genre, authorId: 'me', readers: 0 }],
          nodes: [...s.nodes, ...nodes],
          chapters: [...s.chapters, chapter],
        }));
        return nodes[0].id;
      },
      removeStory(storyId: string) {
        setState((s) => {
          const ids = new Set(s.nodes.filter((n) => n.storyId === storyId).map((n) => n.id));
          return {
            ...s,
            stories: s.stories.filter((st) => st.id !== storyId),
            nodes: s.nodes.filter((n) => n.storyId !== storyId),
            chapters: s.chapters.filter((c) => !ids.has(c.nodeId)),
          };
        });
      },
      addStop(storyId: string, stop: NewStop): string {
        const order = stateRef.current.nodes.filter((n) => n.storyId === storyId).length;
        const node = createNode(storyId, order, stop);
        const chapter = stop.body ? firstChapter(node.id, stop.body, stateRef.current.offline) : null;
        setState((s) => ({
          ...s,
          nodes: [...s.nodes, node],
          chapters: chapter ? [...s.chapters, chapter] : s.chapters,
        }));
        return node.id;
      },
      removeNode(nodeId: string) {
        setState((s) => ({
          ...s,
          nodes: s.nodes.filter((n) => n.id !== nodeId),
          chapters: s.chapters.filter((c) => c.nodeId !== nodeId),
        }));
      },
      visit(storyId: string, nodeId: string, mode: VisitMode = 'arrival') {
        setState((s) => {
          const visited = s.progress[storyId] ?? [];
          if (visited.includes(nodeId)) return s;
          return {
            ...s,
            progress: { ...s.progress, [storyId]: [...visited, nodeId] },
            visitModes: { ...s.visitModes, [storyId]: { ...s.visitModes[storyId], [nodeId]: mode } },
          };
        });
      },
      restartRoute(storyId: string) {
        setState((s) => ({
          ...s,
          progress: { ...s.progress, [storyId]: [] },
          visitModes: { ...s.visitModes, [storyId]: {} },
        }));
      },
      setOffline(offline: boolean) {
        const pending = stateRef.current.chapters.filter((c) => c.pending).length;
        setState((s) => ({
          ...s,
          offline,
          chapters: offline ? s.chapters : s.chapters.map((c) => (c.pending ? { ...c, pending: undefined } : c)),
        }));
        if (!offline && pending > 0) {
          toast(pending === 1 ? 'Volvió la señal. Tu aporte ya se publicó.' : `Volvió la señal. Se publicaron ${pending} aportes.`);
        }
      },
      markActivityRead() {
        setState((s) => ({ ...s, activity: s.activity.map((a) => ({ ...a, read: true })) }));
      },
      dismissTip() {
        setState((s) => ({ ...s, tipDismissed: true }));
      },
      setScan(scan: ScanSetup) {
        setState((s) => ({ ...s, scan }));
      },
      setHints(hints: boolean) {
        setState((s) => ({ ...s, hints, tipDismissed: false }));
      },
      toggleTraffic() {
        setState((s) => ({ ...s, traffic: !s.traffic }));
      },
      toggleFavorite(nodeId: string) {
        setState((s) => ({
          ...s,
          favorites: s.favorites.includes(nodeId) ? s.favorites.filter((id) => id !== nodeId) : [...s.favorites, nodeId],
        }));
      },
      setTheme(theme: ThemePreference) {
        setState((s) => ({ ...s, theme }));
      },
      reset() {
        // Participant data goes back to the seed; the moderator's setup stays.
        setState((s) => ({ ...createSeed(), scan: s.scan, hints: s.hints }));
      },
    };
  }, [toast]);

  return { state, actions, toasts, toast, dismissToast, storageAvailable };
}

type Store = ReturnType<typeof useStoreValue>;
const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}
