import { useState } from 'react';
import { Crosshair, MapPin, Route, Undo2 } from 'lucide-react';
import { GenrePicker, PanelHeading } from '../components/ui';
import { FEATURES } from '../config';
import { OPEN_STOP_TITLE, distanceMeters, navigate } from '../lib/utils';
import { useStore } from '../state/store';
import type { Genre, LatLng } from '../types';

interface PinDraft {
  place: string;
  title: string;
  body: string;
  genre: Genre;
}

export type CreateFlow =
  | { tool: 'none' }
  | { tool: 'pin'; point?: LatLng; extendStoryId?: string; draft?: PinDraft; adjusting?: boolean }
  | { tool: 'route'; points: LatLng[]; details: boolean };

const EMPTY_PIN_DRAFT: PinDraft = { place: '', title: '', body: '', genre: 'ficcion' };
const MIN_BODY = 30;
const OFFLINE_SUBMIT = 'Guardar para enviar luego';
const OFFLINE_SAVED = 'Guardado. Se publicará cuando vuelva la señal.';
export const MAX_STOPS = 8;

interface Props {
  flow: CreateFlow;
  setFlow: (flow: CreateFlow) => void;
  addPoint: (p: LatLng) => void;
  center: () => LatLng;
}

export function CreatePanel({ flow, setFlow, addPoint, center }: Props) {
  const { state } = useStore();
  if (flow.tool === 'pin') return <PinFlow flow={flow} setFlow={setFlow} addPoint={addPoint} center={center} />;
  if (flow.tool === 'route') return <RouteFlow flow={flow} setFlow={setFlow} addPoint={addPoint} center={center} />;

  const open = state.nodes.filter((n) => !state.chapters.some((c) => c.nodeId === n.id));
  return (
    <div className="panel">
      <PanelHeading title="¿Qué quieres crear?" />
      <div className="tools">
        <button className="tool" onClick={() => setFlow({ tool: 'pin' })}>
          <MapPin size={22} aria-hidden="true" />
          <span>
            <strong>Anclar nodo</strong>
            <small>Una escena en un punto del mapa</small>
          </span>
        </button>
        {FEATURES.routes && (
          <button className="tool" onClick={() => setFlow({ tool: 'route', points: [], details: false })}>
            <Route size={22} aria-hidden="true" />
            <span>
              <strong>Dibujar ruta</strong>
              <small>Una historia que avanza por varios lugares</small>
            </span>
          </button>
        )}
      </div>
      {open.length > 0 && (
        <>
          <h2 className="section-title">¿Sin idea? Empieza por una parada abierta</h2>
          <ul className="list">
            {open.map((node) => (
              <li key={node.id}>
                <a className="row" href={`#/n/${node.id}`}>
                  <span className="row__main">
                    <strong>{node.place}</strong>
                    <span className="serif">{state.stories.find((s) => s.id === node.storyId)?.title}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function PinFlow({ flow, setFlow, addPoint, center }: Props & { flow: Extract<CreateFlow, { tool: 'pin' }> }) {
  const { state, actions, toast } = useStore();
  const extend = flow.extendStoryId ? state.stories.find((s) => s.id === flow.extendStoryId) : undefined;
  const draft = flow.draft ?? EMPTY_PIN_DRAFT;
  const { place, title, body, genre } = draft;
  const [error, setError] = useState<string>();

  const updateDraft = (changes: Partial<PinDraft>) => setFlow({ ...flow, draft: { ...draft, ...changes } });
  const cancel = () => setFlow({ tool: 'none' });

  if (!flow.point) {
    return (
      <div className="panel">
        <PanelHeading title={extend ? 'Elige el siguiente lugar' : 'Anclar nodo'} />
        <p>Toca el mapa donde ocurre la escena.</p>
        <div className="actions-row">
          <button className="btn btn--ghost" onClick={() => addPoint(center())}>
            <Crosshair size={18} aria-hidden="true" /> Usar el centro del mapa
          </button>
          <button className="btn btn--ghost" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  if (flow.adjusting) {
    return (
      <div className="panel">
        <PanelHeading title="Ajustar ubicación" />
        <div className="actions-row">
          <button className="btn btn--ghost btn--small" onClick={() => addPoint(center())}>
            Usar el centro
          </button>
          <button className="btn btn--primary btn--small" onClick={() => setFlow({ ...flow, adjusting: false })}>
            Confirmar ubicación
          </button>
        </div>
      </div>
    );
  }

  const point = flow.point;
  const nearby = state.nodes.find((n) => distanceMeters(n, point) < 60);

  const submit = () => {
    if (!place.trim()) return setError('Indica el nombre del lugar.');
    if (!title.trim()) return setError('Ponle un título a la escena.');
    if (body.trim().length < MIN_BODY) return setError(`Escribe al menos ${MIN_BODY} caracteres de historia.`);
    setError(undefined);
    const stop = { ...point, place: place.trim(), title: title.trim() };
    if (extend) {
      const id = actions.addStop(extend.id, { ...stop, body: body.trim() });
      setFlow({ tool: 'none' });
      navigate(`/n/${id}`);
      toast(state.offline ? OFFLINE_SAVED : 'Nueva parada añadida a la ruta.', {
        actionLabel: 'Deshacer',
        action: () => { actions.removeNode(id); navigate('/'); },
      });
      return;
    }
    const id = actions.createStory({ title: title.trim(), genre, stops: [stop], firstBody: body.trim() });
    setFlow({ tool: 'none' });
    navigate(`/n/${id}`);
    toast(state.offline ? OFFLINE_SAVED : 'Tu historia ya está en el mapa.');
  };

  return (
    <div className="panel">
      <PanelHeading title={extend ? `Nueva parada de «${extend.title}»` : 'Nuevo nodo'} />
      {nearby && (
        <p className="notice">
          Ya existe una historia a pocos metros, en {nearby.place}. <a href={`#/n/${nearby.id}`}>Ver si prefieres continuarla</a>
        </p>
      )}
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <button type="button" className="btn btn--ghost" onClick={() => setFlow({ ...flow, adjusting: true })}>
          Ajustar ubicación en el mapa
        </button>
        <div className="field">
          <label htmlFor="place">Nombre del lugar</label>
          <input id="place" value={place} onChange={(e) => updateDraft({ place: e.target.value })} placeholder="Ej. Café de la esquina" />
        </div>
        <div className="field">
          <label htmlFor="title">Título de la escena</label>
          <input id="title" value={title} onChange={(e) => updateDraft({ title: e.target.value })} />
        </div>
        {!extend && <GenrePicker value={genre} onChange={(genre) => updateDraft({ genre })} />}
        <div className="field">
          <label htmlFor="scene">Qué pasa aquí</label>
          <textarea id="scene" className="serif" rows={6} value={body} onChange={(e) => updateDraft({ body: e.target.value })} />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions-row">
          <button type="submit" className="btn btn--primary">
            {state.offline ? OFFLINE_SUBMIT : 'Publicar en el mapa'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}

function RouteFlow({ flow, setFlow, addPoint, center }: Props & { flow: Extract<CreateFlow, { tool: 'route' }> }) {
  const { state, actions, toast } = useStore();
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState<Genre>('ficcion');
  const [places, setPlaces] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string>();
  const [triedToFinish, setTriedToFinish] = useState(false);
  const { points } = flow;

  if (!flow.details) {
    const remaining = 2 - points.length;
    return (
      <div className="panel">
        <PanelHeading title="Dibujar ruta" />
        <p aria-live="polite">
          {points.length === 0 && 'Toca el mapa para marcar la primera parada.'}
          {points.length === 1 && 'Bien. Toca el siguiente lugar por donde pasa la historia.'}
          {points.length >= 2 && `${points.length} paradas. Puedes añadir más o terminar.`}
        </p>
        <div className="actions-row">
          <button className="btn btn--ghost" onClick={() => addPoint(center())} disabled={points.length >= MAX_STOPS}>
            <Crosshair size={18} aria-hidden="true" /> Usar el centro
          </button>
          <button
            className="btn btn--ghost"
            disabled={points.length === 0}
            onClick={() => setFlow({ ...flow, points: points.slice(0, -1) })}
          >
            <Undo2 size={18} aria-hidden="true" /> Quitar última
          </button>
        </div>
        <div className="actions-row">
          <button
            className="btn btn--primary"
            onClick={() => {
              if (remaining > 0) return setTriedToFinish(true);
              setTriedToFinish(false);
              setError(undefined);
              setFlow({ ...flow, details: true });
            }}
          >
            Terminar ruta
          </button>
          <button className="btn btn--ghost" onClick={() => setFlow({ tool: 'none' })}>
            Cancelar
          </button>
        </div>
        {triedToFinish && remaining > 0 && (
          <p className="error" role="alert">
            Una ruta necesita al menos 2 paradas. {remaining === 1 ? 'Falta 1.' : `Faltan ${remaining}.`}
          </p>
        )}
      </div>
    );
  }

  const submit = () => {
    if (!title.trim()) return setError('Ponle un título a la ruta.');
    if (!places[0]?.trim()) return setError('Indica al menos el nombre de la primera parada.');
    if (body.trim().length < MIN_BODY) return setError(`Escribe al menos ${MIN_BODY} caracteres para abrir la historia.`);
    const stops = points.map((p, i) => ({
      ...p,
      place: places[i]?.trim() || `Parada ${i + 1}`,
      // The first stop opens the story, so it carries the story title (no extra heading).
      title: i === 0 ? title.trim() : OPEN_STOP_TITLE,
    }));
    const id = actions.createStory({ title: title.trim(), genre, stops, firstBody: body.trim() });
    setFlow({ tool: 'none' });
    navigate(`/n/${id}`);
    toast(state.offline ? OFFLINE_SAVED : `Ruta publicada. ${stops.length - 1} paradas esperan autores.`);
  };

  return (
    <div className="panel">
      <PanelHeading title="Detalles de la ruta" />
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="field">
          <label htmlFor="route-title">Título de la historia</label>
          <input id="route-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <GenrePicker value={genre} onChange={setGenre} />
        {points.map((_, i) => (
          <div className="field" key={i}>
            <label htmlFor={`stop-${i}`}>Lugar de la parada {i + 1}{i > 0 && ' (opcional)'}</label>
            <input
              id={`stop-${i}`}
              value={places[i] ?? ''}
              onChange={(e) => {
                const next = [...places];
                next[i] = e.target.value;
                setPlaces(next);
              }}
            />
          </div>
        ))}
        <div className="field">
          <label htmlFor="route-body">Cómo empieza, en la parada 1</label>
          <textarea id="route-body" className="serif" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="help">
            <span>Las demás paradas quedan abiertas para que otros las escriban, o tú después.</span>
          </p>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions-row">
          <button type="submit" className="btn btn--primary">
            {state.offline ? OFFLINE_SUBMIT : 'Publicar ruta'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => setFlow({ ...flow, details: false })}>
            Volver al mapa
          </button>
        </div>
      </form>
    </div>
  );
}
