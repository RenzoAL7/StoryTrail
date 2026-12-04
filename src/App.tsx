import { useEffect, useMemo, useRef, useState } from 'react';
import type L from 'leaflet';
import { Bell, Car, ChevronDown, ChevronUp, CloudOff, Map as MapIcon, Route, ScanLine, UserRound, X } from 'lucide-react';
import { StoryMap } from './components/StoryMap';
import { FEATURES } from './config';
import type { MapDraft } from './components/StoryMap';
import { useTheme } from './lib/theme';
import { insideLima, navigate, normalizeSearch, useHashPath } from './lib/utils';
import { AccountRoutes } from './panels/AccountRoutes';
import { CreatePanel, MAX_STOPS } from './panels/CreatePanel';
import type { CreateFlow } from './panels/CreatePanel';
import { EditorPanel } from './panels/EditorPanel';
import { ExplorePanel } from './panels/ExplorePanel';
import { ModeratorPanel } from './panels/ModeratorPanel';
import { NodePanel } from './panels/NodePanel';
import { QrPanel } from './panels/QrPanel';
import { RoutesPanel, WalkPanel } from './panels/RoutesPanels';
import { useStore } from './state/store';
import type { Genre, LatLng } from './types';

type Size = 'peek' | 'half' | 'full';
const MOBILE_LAYOUT = '(max-width: 860px)';

const NAV = [
  { href: '#/', label: 'Mapa', icon: MapIcon, match: (s: string) => s === '' || s === 'n' },
  { href: '#/rutas', label: 'Rutas', icon: Route, match: (s: string) => s === 'rutas' || s === 'recorrer', hidden: !FEATURES.routes },
  { href: '#/qr', label: 'Escanear', icon: ScanLine, match: (s: string) => s === 'qr' || s === 'q' },
  { href: '#/actividad', label: 'Actividad', icon: Bell, match: (s: string) => s === 'actividad' },
  { href: '#/perfil', label: 'Tú', icon: UserRound, match: (s: string) => s === 'perfil' },
].filter((item) => !item.hidden);

export function App() {
  const { state, actions, toasts, toast, dismissToast } = useStore();
  const path = useHashPath();
  const parts = path.split('/').filter(Boolean);
  const section = parts[0] ?? '';

  const [writing, setWriting] = useState(false);
  const [flow, setFlow] = useState<CreateFlow>({ tool: 'none' });
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState<Genre | null>(null);
  const [sizeOverride, setSizeOverride] = useState<Size | null>(null);
  const [mobileLayout, setMobileLayout] = useState(() => window.matchMedia(MOBILE_LAYOUT).matches);
  const mapRef = useRef<L.Map | null>(null);
  useTheme(state.theme);

  useEffect(() => {
    const layout = window.matchMedia(MOBILE_LAYOUT);
    const update = () => setMobileLayout(layout.matches);
    layout.addEventListener('change', update);
    update();
    return () => layout.removeEventListener('change', update);
  }, []);

  // Old links to hidden route screens (bookmarks, activity, saved drafts) land on the map.
  // Task links for usability sessions on the participant's own phone (#/tarea/1 to 5):
  // each one prepares its scenario and lands on the map without showing moderator controls.
  const task = section === 'tarea' ? Number(parts[1]) : undefined;
  const appliedTask = useRef(false);
  useEffect(() => {
    if (task === undefined) {
      appliedTask.current = false;
      return;
    }
    // StrictMode runs effects twice; apply each visit once.
    if (appliedTask.current) return;
    appliedTask.current = true;
    resetSessionView();
    if (task === 1) {
      // First task of a new participant: start from the sample data.
      actions.reset();
      actions.setHints(false);
    }
    if (task === 3) actions.setScan({ outcome: 'correcto', nodeId: 'n-kennedy' });
    if (task === 4) actions.setScan({ outcome: 'danado', nodeId: 'n-amor' });
    if (task >= 1 && task <= 5) {
      actions.setOffline(task === 5);
      toast(`Listo. Empieza la tarea ${task}.`);
    }
    window.location.replace('#/');
    // Runs when the link changes; the actions are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task]);

  const hiddenRoute = !FEATURES.routes && (section === 'rutas' || section === 'recorrer' || (section === 'qr' && parts[1] === 'ruta'));
  useEffect(() => {
    if (hiddenRoute) window.location.replace('#/');
  }, [hiddenRoute]);

  const nodeId = section === 'n' ? parts[1] : undefined;
  const isEditor = section === 'n' && parts[2] === 'escribir';
  const walkStory = section === 'recorrer' && FEATURES.routes ? parts[1] : undefined;
  const onHome = section === '';
  const creating = onHome && writing;
  const pinPoint = creating && flow.tool === 'pin' ? flow.point : undefined;
  const routePoints = creating && flow.tool === 'route' ? flow.points : undefined;
  const adjustingPin = Boolean(pinPoint && flow.tool === 'pin' && flow.adjusting);
  const placing = creating && ((flow.tool === 'pin' && (!pinPoint || adjustingPin)) || (flow.tool === 'route' && !flow.details));

  useEffect(() => setSizeOverride(null), [path, writing, flow.tool, placing]);

  useEffect(() => {
    if (!mobileLayout || !adjustingPin || !pinPoint) return;
    mapRef.current?.panInside([pinPoint.lat, pinPoint.lng], {
      paddingTopLeft: [24, 112],
      paddingBottomRight: [24, 148],
      animate: false,
    });
  }, [mobileLayout, adjustingPin, pinPoint]);

  const chapterCount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of state.chapters) counts[c.nodeId] = (counts[c.nodeId] ?? 0) + 1;
    return counts;
  }, [state.chapters]);

  const visited = useMemo(() => new Set(Object.values(state.progress).flat()), [state.progress]);

  const visibleNodes = useMemo(() => {
    const q = normalizeSearch(query.trim());
    return state.nodes.filter((n) => {
      const story = state.stories.find((s) => s.id === n.storyId);
      if (!story || (genre && story.genre !== genre)) return false;
      return !q || normalizeSearch(`${n.place} ${n.district} ${story.title}`).includes(q);
    });
  }, [state.nodes, state.stories, query, genre]);

  const selected = nodeId ? state.nodes.find((n) => n.id === nodeId) : undefined;
  const activeStoryId = walkStory ?? selected?.storyId;

  const focus = useMemo<LatLng[] | undefined>(() => {
    if (selected) return [selected];
    if (!walkStory) return undefined;
    const stops = state.nodes.filter((n) => n.storyId === walkStory);
    const current = stops.sort((a, b) => a.order - b.order).find((n) => !state.progress[walkStory]?.includes(n.id));
    return current ? [current] : stops;
  }, [selected, walkStory, state.nodes, state.progress]);

  const draft = useMemo<MapDraft | undefined>(() => {
    if (pinPoint) return { points: [pinPoint], draggable: !mobileLayout || adjustingPin };
    if (routePoints) return { points: routePoints, draggable: false };
    return undefined;
  }, [pinPoint, routePoints, mobileLayout, adjustingPin]);

  const addPoint = (p: LatLng) => {
    if (!insideLima(p)) {
      toast('Ese punto está fuera de Lima. Elige uno dentro del mapa.', { tone: 'error' });
      return;
    }
    if (flow.tool === 'pin') setFlow({ ...flow, point: p });
    if (flow.tool === 'route' && !flow.details) {
      if (flow.points.some((stop) => stop.lat === p.lat && stop.lng === p.lng)) {
        toast('Ya hay una parada en ese punto. Elige otro lugar.', { tone: 'error' });
        return;
      }
      if (flow.points.length >= MAX_STOPS) {
        toast(`Una ruta admite hasta ${MAX_STOPS} paradas.`, { tone: 'error' });
        return;
      }
      setFlow({ ...flow, points: [...flow.points, p] });
    }
  };

  const center = (): LatLng => {
    const c = mapRef.current?.getCenter();
    return c ? { lat: c.lat, lng: c.lng } : { lat: -12.1, lng: -77.03 };
  };

  const startAddPlace = (storyId: string) => {
    setWriting(true);
    setFlow({ tool: 'pin', extendStoryId: storyId });
    navigate('/');
  };

  const resetSessionView = () => {
    setWriting(false);
    setFlow({ tool: 'none' });
    setQuery('');
    setGenre(null);
    setSizeOverride(null);
  };

  let defaultSize: Size = 'half';
  if (onHome && !writing) defaultSize = 'peek';
  if (creating && flow.tool === 'none') defaultSize = 'half';
  if (placing) defaultSize = 'peek';
  if (creating && !placing && flow.tool !== 'none') defaultSize = 'full';
  if (isEditor || section === 'qr' || section === 'q' || section === 'actividad' || section === 'perfil' || section === 'moderador') defaultSize = 'full';
  const mobilePinAdjustment = mobileLayout && adjustingPin;
  const size = mobilePinAdjustment ? 'peek' : sizeOverride ?? defaultSize;
  // Matches the sheet heights in styles.css (peek 148px, half 58dvh).
  const bottomInset = size === 'peek' ? 148 : size === 'half' ? Math.round(window.innerHeight * 0.58) : 0;
  const shrink = () => { if (size !== 'peek') setSizeOverride(size === 'full' ? 'half' : 'peek'); };
  const grow = () => { if (size !== 'full') setSizeOverride(size === 'peek' ? 'half' : 'full'); };
  // Swipe on the sheet's top strip: drag down to lower it, up to raise it.
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  const onSheetPointerDown = (e: React.PointerEvent) => { dragStart.current = e.clientY; };
  const onSheetPointerUp = (e: React.PointerEvent) => {
    if (dragStart.current === null) return;
    const dy = e.clientY - dragStart.current;
    dragStart.current = null;
    dragged.current = Math.abs(dy) > 40;
    if (dy > 40) { if (dy > 260 && size === 'full') setSizeOverride('peek'); else shrink(); }
    else if (dy < -40) { if (dy < -260 && size === 'peek') setSizeOverride('full'); else grow(); }
  };

  const unread = state.activity.filter((a) => !a.read).length;
  const rolePill = creating || isEditor ? 'Escribiendo' : 'Leyendo';

  let panel;
  if (section === 'n' && nodeId && isEditor) panel = <EditorPanel key={path} nodeId={nodeId} photoMode={FEATURES.photos && parts[3] === 'foto'} />;
  else if (section === 'n' && nodeId) panel = <NodePanel id={nodeId} chapterId={parts[2] === 'aporte' ? parts[3] : undefined} onAddPlace={startAddPlace} />;
  else if (section === 'rutas' && FEATURES.routes) panel = <RoutesPanel />;
  else if (section === 'recorrer' && walkStory) panel = <WalkPanel storyId={walkStory} />;
  else if (section === 'qr' && parts[1] === 'ruta' && FEATURES.routes) panel = <QrPanel key={path} initialCode={parts[2]} fromRoute={parts[2]} />;
  else if (section === 'qr') panel = <QrPanel key={path} />;
  else if (section === 'q') panel = <QrPanel key={path} initialCode={parts[1]} />;
  else if (section === 'actividad' || section === 'perfil') panel = <AccountRoutes section={section} />;
  else if (section === 'moderador') panel = <ModeratorPanel onReset={resetSessionView} />;
  else if (creating) panel = <CreatePanel flow={flow} setFlow={setFlow} addPoint={addPoint} center={center} />;
  else panel = <ExplorePanel nodes={visibleNodes} query={query} genre={genre} onQuery={setQuery} onGenre={setGenre} />;

  return (
    <div className="app">
      <div className="brand">
        <span className="brand__mark" aria-hidden="true" />
        <span className="brand__name">StoryTrail</span>
        <span className="brand__role">{rolePill}</span>
      </div>

      <nav className="nav" aria-label="Principal">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = item.match(section);
          return (
            <a key={item.href} href={item.href} className={active ? 'nav__item is-active' : 'nav__item'} aria-current={active ? 'page' : undefined}>
              <span className="nav__icon">
                <Icon size={21} aria-hidden="true" />
                {item.label === 'Actividad' && unread > 0 && <span className="badge">{unread}</span>}
              </span>
              {item.label}
              {item.label === 'Actividad' && unread > 0 && <span className="sr-only"> ({unread} sin leer)</span>}
            </a>
          );
        })}
      </nav>

      <main className="map-wrap" data-panel-size={size} inert={mobileLayout && size === 'full'}>
        <StoryMap
          mapRef={mapRef}
          nodes={onHome && !writing ? visibleNodes : state.nodes}
          stories={state.stories}
          chapterCount={chapterCount}
          visited={visited}
          selectedId={nodeId}
          activeStoryId={activeStoryId}
          focus={focus}
          draft={draft}
          placing={placing}
          showTraffic={state.traffic && !placing}
          bottomInset={bottomInset}
          onNodeClick={(id) => {
            if (!placing) navigate(`/n/${id}`);
          }}
          onMapClick={(p) => {
            if (placing) addPoint(p);
          }}
          onDraftMove={(p) => {
            if (flow.tool === 'pin') setFlow({ ...flow, point: p });
          }}
        />

        <div className="map-top">
          {onHome && (
            <div className="segmented" role="group" aria-label="Modo del mapa">
              <button className={!writing ? 'is-on' : ''} aria-pressed={!writing} onClick={() => setWriting(false)}>
                Leer
              </button>
              <button className={writing ? 'is-on' : ''} aria-pressed={writing} onClick={() => setWriting(true)}>
                Crear
              </button>
            </div>
          )}
          {placing && (
            <p className="map-hint" role="status">
              {adjustingPin ? 'Arrastra el marcador o toca otra ubicación' : flow.tool === 'pin' ? 'Toca dónde ocurre la escena' : 'Toca cada parada en orden'}
              {!adjustingPin && (
                <button aria-label="Cancelar" onClick={() => setFlow({ tool: 'none' })}>
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </p>
          )}
          {!placing && (
            <button className={state.traffic ? 'traffic-toggle is-on' : 'traffic-toggle'} aria-pressed={state.traffic} onClick={actions.toggleTraffic}>
              <Car size={16} aria-hidden="true" /> Tráfico
            </button>
          )}
          {!placing && state.traffic && (
            <p className="traffic-legend">
              Simulado:
              <span className="traffic-key traffic-key--1">fluido</span>
              <span className="traffic-key traffic-key--2">moderado</span>
              <span className="traffic-key traffic-key--3">congestionado</span>
            </p>
          )}
          {state.offline && (
            <p className="offline" role="status">
              <CloudOff size={15} aria-hidden="true" /> Sin señal
            </p>
          )}
        </div>
      </main>

      {mobileLayout && size === 'full' && !mobilePinAdjustment && (
        <button className="sheet-scrim" aria-label="Bajar panel y ver el mapa" onClick={shrink} />
      )}

      <aside className="side" data-size={size}>
        {!mobilePinAdjustment && (
          <div
            className="sheet-controls"
            role="group"
            aria-label="Tamaño del panel"
            onPointerDown={onSheetPointerDown}
            onPointerUp={onSheetPointerUp}
            onPointerCancel={() => { dragStart.current = null; }}
            onClickCapture={(e) => {
              // A swipe already resized the sheet; don't let the button's click resize it again.
              if (dragged.current) { e.stopPropagation(); e.preventDefault(); dragged.current = false; }
            }}
          >
            <button className="handle" aria-label="Reducir panel" aria-disabled={size === 'peek'} onClick={shrink}>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            <button
              className="handle handle--grip"
              aria-label={size === 'peek' ? 'Expandir panel' : 'Bajar panel'}
              onClick={() => (size === 'peek' ? grow() : shrink())}
            >
              <span className="handle__bar" aria-hidden="true" />
            </button>
            <button className="handle" aria-label="Expandir panel" aria-disabled={size === 'full'} onClick={grow}>
              <ChevronUp size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="side__scroll">{panel}</div>
      </aside>

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.tone === 'error' ? 'toast toast--error' : 'toast'}>
            <span>{t.message}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action?.();
                  dismissToast(t.id);
                }}
              >
                {t.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
