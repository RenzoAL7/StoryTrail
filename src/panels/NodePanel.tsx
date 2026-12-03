import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { BookOpen, Bookmark, Camera, ChevronLeft, ChevronRight, CloudOff, Footprints, Heart, MapPinPlus, PenLine, QrCode, ScanLine } from 'lucide-react';
import { Avatar, GenreTag, PanelHeading } from '../components/ui';
import { FEATURES } from '../config';
import { OPEN_STOP_TITLE, buildThread, navigate, qrUrl, timeAgo } from '../lib/utils';
import { useStore } from '../state/store';
import { TRAFFIC_LABEL, trafficAt } from '../lib/traffic';

export function NodePanel({ id, chapterId, onAddPlace }: { id: string; chapterId?: string; onAddPlace: (storyId: string) => void }) {
  const { state, actions } = useStore();
  const [poster, setPoster] = useState(false);
  const linkedChapter = useRef<HTMLElement>(null);
  const node = state.nodes.find((n) => n.id === id);
  const story = node && state.stories.find((s) => s.id === node.storyId);
  const thread = buildThread(state.chapters, id, state.choices);
  const showsLinkedChapter = thread.some(({ chapter }) => chapter.id === chapterId);

  useLayoutEffect(() => {
    if (chapterId) actions.selectChapter(id, chapterId);
  }, [actions, chapterId, id]);

  useEffect(() => {
    if (showsLinkedChapter) linkedChapter.current?.scrollIntoView({ block: 'nearest' });
  }, [chapterId, showsLinkedChapter]);

  if (!node || !story) {
    return (
      <div className="panel">
        <PanelHeading title="Este lugar ya no existe" back="#/" />
        <p>Puede haber sido retirado por su autor. Vuelve al mapa para explorar otros.</p>
      </div>
    );
  }

  const stops = state.nodes.filter((n) => n.storyId === story.id).sort((a, b) => a.order - b.order);
  const position = stops.findIndex((n) => n.id === node.id);
  const prev = stops[position - 1];
  const next = stops[position + 1];
  // Without routes the other stops are not visible, so only this place's authors are counted.
  const counted = FEATURES.routes ? stops : [node];
  const authors = new Set(
    state.chapters.filter((c) => counted.some((s) => s.id === c.nodeId)).map((c) => c.authorId),
  );
  const open = thread.length === 0;
  const saved = state.favorites.includes(node.id);

  return (
    <div className="panel">
      <PanelHeading title={open ? node.place : story.title} back="#/">
        <p className="muted">
          {open ? story.title : node.place}
          {node.district && ` · ${node.district}`}
        </p>
      </PanelHeading>

      <div className="meta-row">
        <GenreTag genre={story.genre} />
        <span className="muted small">
          {authors.size === 1 ? '1 autor' : `${authors.size} autores`}
          {FEATURES.routes && ` · ${story.readers} recorridos`}
        </span>
      </div>

      {state.traffic && <p className="muted small">Tráfico cercano: {TRAFFIC_LABEL[trafficAt(node.id)]} (simulado)</p>}

      {!open && (
        <button
          className={saved ? 'chip chip--save is-on' : 'chip chip--save'}
          aria-pressed={saved}
          onClick={() => actions.toggleFavorite(node.id)}
        >
          <Bookmark size={15} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
          {saved ? 'Guardada en favoritas' : 'Guardar en favoritas'}
        </button>
      )}

      {FEATURES.routes && stops.length > 1 && (
        <nav className="stops" aria-label="Paradas de la ruta">
          {prev ? (
            <a className="icon-btn" href={`#/n/${prev.id}`} aria-label={`Parada anterior: ${prev.place}`}>
              <ChevronLeft size={20} aria-hidden="true" />
            </a>
          ) : (
            <span className="icon-btn is-disabled" aria-hidden="true">
              <ChevronLeft size={20} />
            </span>
          )}
          <span className="stops__label">
            Parada {position + 1} de {stops.length}
          </span>
          {next ? (
            <a className="icon-btn" href={`#/n/${next.id}`} aria-label={`Parada siguiente: ${next.place}`}>
              <ChevronRight size={20} aria-hidden="true" />
            </a>
          ) : (
            <span className="icon-btn is-disabled" aria-hidden="true">
              <ChevronRight size={20} />
            </span>
          )}
          <a className="btn btn--small btn--ghost" href={`#/recorrer/${story.id}`}>
            <Footprints size={16} aria-hidden="true" /> Recorrer
          </a>
        </nav>
      )}

      {open ? (
        <div className="empty empty--open">
          <h2>Este lugar espera su historia</h2>
          <p>
            {FEATURES.routes
              ? 'La ruta llega hasta aquí y nadie la ha escrito. Puedes empezar leyendo la parada anterior o escribir directamente.'
              : `Forma parte de «${story.title}», pero nadie ha escrito todavía lo que pasa aquí. Puedes ser la primera persona.`}
          </p>
        </div>
      ) : (
        <div className="thread">
          {node.title !== story.title && node.title !== OPEN_STOP_TITLE && <h2 className="scene">{node.title}</h2>}
          {thread.map(({ chapter, siblings, index, forkKey }) => {
            const author = state.users.find((u) => u.id === chapter.authorId);
            const liked = state.liked.includes(chapter.id);
            return (
              <article key={forkKey} className="chapter" ref={chapter.id === chapterId ? linkedChapter : undefined}>
                {siblings.length > 1 && (
                  <VersionControls
                    index={index}
                    count={siblings.length}
                    onChange={(nextIndex) => actions.setChoice(forkKey, siblings[nextIndex].id)}
                  />
                )}
                {chapter.photo && <img className="chapter__photo" src={chapter.photo} alt={chapter.body || 'Foto del lugar aportada por un autor'} />}
                {chapter.body && <p className="serif chapter__body">{chapter.body}</p>}
                <footer className="chapter__foot">
                  <Avatar user={author} />
                  <span className="small">
                    {author?.name} · {timeAgo(chapter.createdAt)}
                    {chapter.pending && <em className="pending"> · Pendiente de enviar</em>}
                  </span>
                  <button
                    className={liked ? 'like is-on' : 'like'}
                    aria-pressed={liked}
                    aria-label={`Me gusta, ${chapter.likes}`}
                    onClick={() => actions.toggleLike(chapter.id)}
                  >
                    <Heart size={16} aria-hidden="true" fill={liked ? 'currentColor' : 'none'} /> {chapter.likes}
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {state.offline && (
        <p className="notice">
          <CloudOff size={16} aria-hidden="true" /> Sin señal. Esta es una copia guardada y lo que escribas se enviará al volver la conexión.
        </p>
      )}

      <div className="actions-sticky">
        <button className="btn btn--primary" onClick={() => navigate(`/n/${node.id}/escribir`)}>
          <PenLine size={18} aria-hidden="true" /> {open ? 'Escribir esta parada' : 'Continuar aquí'}
        </button>
        {FEATURES.photos && (
          <button className="btn btn--ghost" onClick={() => navigate(`/n/${node.id}/escribir/foto`)}>
            <Camera size={18} aria-hidden="true" /> Foto
          </button>
        )}
        {FEATURES.routes && (
          <button className="btn btn--ghost" onClick={() => onAddPlace(story.id)}>
            <MapPinPlus size={18} aria-hidden="true" /> Otro lugar
          </button>
        )}
      </div>

      <button className="link-btn" onClick={() => setPoster(true)}>
        <QrCode size={16} aria-hidden="true" /> Ver cartel QR de este lugar
      </button>

      {poster && <QrPoster place={node.place} story={story.title} code={node.qr} onClose={() => setPoster(false)} />}
    </div>
  );
}

function VersionControls({ index, count, onChange }: { index: number; count: number; onChange: (index: number) => void }) {
  const previousButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const usedDirection = useRef<-1 | 1>(null);

  useLayoutEffect(() => {
    const direction = usedDirection.current;
    if (direction === null) return;
    usedDirection.current = null;
    const used = direction === -1 ? previousButton.current : nextButton.current;
    const other = direction === -1 ? nextButton.current : previousButton.current;
    (used?.disabled ? other : used)?.focus();
  }, [index]);

  const move = (direction: -1 | 1) => {
    usedDirection.current = direction;
    onChange(index + direction);
  };

  return (
    <div className="versions">
      <span aria-live="polite">Versión {index + 1} de {count}</span>
      <button ref={previousButton} className="icon-btn" disabled={index === 0} aria-label="Versión anterior" onClick={() => move(-1)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button ref={nextButton} className="icon-btn" disabled={index === count - 1} aria-label="Versión siguiente" onClick={() => move(1)}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function QrPoster(props: { place: string; story: string; code: string; onClose: () => void }) {
  const { place, story, code, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [src, setSrc] = useState('');

  useEffect(() => {
    // StrictMode runs effects twice; opening an already open dialog would throw.
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    QRCode.toDataURL(qrUrl(code), { width: 520, margin: 1, errorCorrectionLevel: 'H', color: { dark: '#20282B', light: '#FFFFFF' } }).then(setSrc);
  }, [code]);

  return (
    <dialog ref={dialog} className="poster" aria-labelledby={headingId} onClose={onClose}>
      <p className="poster__brand">StoryTrail</p>
      <h2 id={headingId}>{place}</h2>
      <p className="serif">Aquí ocurre una escena de «{story}»</p>
      <ol className="poster__steps" aria-label="Cómo funciona">
        <li>
          <ScanLine size={22} aria-hidden="true" /> Escanea
        </li>
        <li>
          <BookOpen size={22} aria-hidden="true" /> Lee la historia
        </li>
        <li>
          <PenLine size={22} aria-hidden="true" /> Continúala
        </li>
      </ol>
      {src && <img src={src} alt={`Código QR de ${place}`} />}
      <p className="poster__code">
        Si no escanea, ingresa <strong>{code}</strong>
      </p>
      <p className="small muted">Solo abre la historia. No pide datos ni descargas.</p>
      <p className="poster__about">
        <strong>¿Quiénes somos?</strong> Estudiantes de Ingeniería de Sistemas de la Universidad de Lima. StoryTrail es un
        proyecto universitario de historias ancladas a lugares reales.
      </p>
      <div className="poster__actions">
        <button className="btn btn--ghost" onClick={() => dialog.current?.close()}>
          Cerrar
        </button>
        <button className="btn btn--primary" onClick={() => window.print()}>
          Imprimir
        </button>
      </div>
    </dialog>
  );
}
