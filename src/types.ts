import type { ThemePreference } from './lib/theme';

export type Genre = 'ficcion' | 'leyenda' | 'recuerdo' | 'recomendacion';
export type ChapterKind = 'capitulo' | 'foto';
export type VisitMode = 'arrival' | 'remote';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  name: string;
}

export interface Story {
  id: string;
  title: string;
  genre: Genre;
  authorId: string;
  /** Readers who finished the route, excluding the current user. */
  readers: number;
}

export interface StoryNode extends LatLng {
  id: string;
  storyId: string;
  order: number;
  title: string;
  place: string;
  district: string;
  qr: string;
  /** Usability-test scenario: another author publishes while the user writes. */
  conflictDemo?: boolean;
}

export interface Chapter {
  id: string;
  nodeId: string;
  parentId: string | null;
  authorId: string;
  kind: ChapterKind;
  body: string;
  photo?: string;
  createdAt: number;
  likes: number;
  pending?: boolean;
}

export interface Activity {
  id: string;
  text: string;
  href: string;
  createdAt: number;
  read: boolean;
}

export interface Draft {
  body: string;
  updatedAt: number;
  parentId?: string | null;
}

export interface AppState {
  users: User[];
  stories: Story[];
  nodes: StoryNode[];
  chapters: Chapter[];
  activity: Activity[];
  drafts: Record<string, Draft>;
  /** Selected version at each fork, keyed by `${nodeId}:${parentId ?? 'root'}`. */
  choices: Record<string, string>;
  /** Visited node ids per story. */
  progress: Record<string, string[]>;
  /** How each stop was read, keyed by story id and node id. Older visits may have no mode. */
  visitModes: Record<string, Record<string, VisitMode>>;
  liked: string[];
  /** Node ids the participant saved to read again. */
  favorites: string[];
  /** Whether the simulated traffic is shown next to the map markers. */
  traffic: boolean;
  conflictDone: string[];
  offline: boolean;
  tipDismissed: boolean;
  /** Moderator setting: what the simulated camera reads on the next scan. */
  scan: ScanSetup;
  /** Moderator setting: show the map tip that explains the markers (off so it does not bias RQ2). */
  hints: boolean;
  /** Participant preference: follow the clock or keep one theme. */
  theme: ThemePreference;
}

export type ScanOutcome = 'correcto' | 'danado' | 'ajeno';

export interface ScanSetup {
  outcome: ScanOutcome;
  /** Place whose sign is scanned (ignored for a foreign QR). */
  nodeId: string;
}
