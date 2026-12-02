import { useRef, useState } from 'react';
import { AlertTriangle, ImagePlus, Trash2 } from 'lucide-react';
import { PanelHeading } from '../components/ui';
import { buildThread, childrenOf, compressImage, navigate } from '../lib/utils';
import { useStore } from '../state/store';
import type { Chapter } from '../types';

const MIN = 30;
const MAX = 1200;
const PHOTO_ERRORS = {
  missingPhoto: 'Elige una foto para publicar.',
  unreadablePhoto: 'No pudimos abrir esa imagen. Prueba con un JPG o PNG.',
};
type EditorError = keyof typeof PHOTO_ERRORS | 'length';

export function EditorPanel({ nodeId, photoMode }: { nodeId: string; photoMode: boolean }) {
  const { state, actions, toast, storageAvailable } = useStore();
  const node = state.nodes.find((n) => n.id === nodeId);
  const story = node && state.stories.find((s) => s.id === node.storyId);
  const draft = photoMode ? undefined : state.drafts[nodeId];

  const [body, setBody] = useState(draft?.body ?? '');
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState<EditorError>();
  const [conflict, setConflict] = useState<Chapter>();
  const initialBody = useRef(body);
  const restored = !photoMode && Boolean(initialBody.current) && body === initialBody.current;

  // The insertion point is fixed when writing starts, so a publication by someone
  // else is detected as a conflict instead of silently moving this text.
  const [parentId, setParentId] = useState<string | null>(() => {
    if (draft?.parentId === null) return null;
    const savedParent = state.chapters.find((chapter) => chapter.nodeId === nodeId && chapter.id === draft?.parentId);
    if (savedParent) return savedParent.id;
    const thread = buildThread(state.chapters, nodeId, state.choices);
    return thread.at(-1)?.chapter.id ?? null;
  });

  if (!node || !story) {
    return (
      <div className="panel">
        <PanelHeading title="Este lugar ya no existe" back="#/" />
      </div>
    );
  }

  const parent = state.chapters.find((c) => c.id === parentId);
  const parentAuthor = parent && state.users.find((u) => u.id === parent.authorId);
  const length = body.trim().length;
  const lengthError = !photoMode && length < MIN
    ? `Escribe al menos ${MIN} caracteres. Te faltan ${MIN - length}.`
    : length > MAX ? `Recorta el texto a ${MAX} caracteres.` : undefined;
  const errorMessage = error === 'length' ? lengthError : error && PHOTO_ERRORS[error];
  const draftStatus = storageAvailable ? 'Borrador guardado en este dispositivo.' : 'Borrador disponible hasta que recargues la página.';

  const finish = (publishParent: string | null) => {
    const created = actions.publishChapter({ nodeId, parentId: publishParent, kind: photoMode ? 'foto' : 'capitulo', body: body.trim(), photo });
    navigate(`/n/${nodeId}`);
    toast(state.offline ? 'Guardado. Se publicará cuando vuelva la señal.' : 'Publicado en el mapa.', {
      actionLabel: 'Deshacer',
      action: () => {
        actions.removeChapter(created.id);
        // A photo caption is not a text draft: restoring it would overwrite or delete
        // the chapter draft the person may have saved for this place.
        if (photoMode) return toast('Foto retirada.');
        actions.saveDraft(nodeId, created.body, created.parentId);
        toast('Publicación retirada. Tu texto sigue en borrador.');
      },
    });
  };

  const submit = () => {
    if (photoMode && !photo) return setError('missingPhoto');
    if (lengthError) return setError('length');
    setError(undefined);
    if (node.conflictDemo && !state.conflictDone.includes(nodeId) && !state.offline) {
      return setConflict(actions.injectConflict(nodeId, parentId));
    }
    finish(parentId);
  };

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    try {
      setPhoto(await compressImage(file));
      setError(undefined);
    } catch {
      setError('unreadablePhoto');
    }
  };

  const others = childrenOf(state.chapters, nodeId, parentId).length;
  const conflictAuthor = conflict && state.users.find((u) => u.id === conflict.authorId);

  return (
    <div className="panel">
      <PanelHeading title={photoMode ? 'Añadir una foto' : 'Escribir aquí'} back={`#/n/${nodeId}`}>
        <p className="muted">
          {node.place} · {story.title}
        </p>
      </PanelHeading>

      <p className="role-note">Sigues en el mismo mapa. Al publicar, tu aporte queda anclado a este punto.</p>

      {parent && !conflict && (
        <div className="context">
          <p className="small muted">Continúas después de {parentAuthor?.name}:</p>
          <p className="serif">{parent.body}</p>
          {others > 0 && (
            <p className="small">
              Ya {others === 1 ? 'hay 1 continuación' : `hay ${others} continuaciones`} en este punto. La tuya se sumará como otra versión.
            </p>
          )}
        </div>
      )}

      {conflict ? (
        <div className="conflict" role="alertdialog" aria-labelledby="conflict-title">
          <h2 id="conflict-title">
            <AlertTriangle size={18} aria-hidden="true" /> {conflictAuthor?.name} publicó en este punto mientras escribías
          </h2>
          <p className="serif">{conflict.body}</p>
          <p className="small">Tu texto sigue intacto. No se ha publicado nada todavía.</p>
          <div className="stack">
            <button className="btn btn--primary" onClick={() => finish(parentId)}>
              Publicar como otra versión
            </button>
            <button
              className="btn btn--ghost"
              onClick={() => {
                setParentId(conflict.id);
                if (!photoMode) actions.saveDraft(nodeId, body, conflict.id);
                setConflict(undefined);
              }}
            >
              Adaptar y seguir después de su capítulo
            </button>
          </div>
        </div>
      ) : (
        <form
          className="form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {photoMode && (
            <div className="field">
              {photo ? (
                <div className="photo-preview">
                  <img src={photo} alt="Vista previa de la foto elegida" />
                  <button type="button" className="btn btn--ghost btn--small" onClick={() => setPhoto(undefined)}>
                    <Trash2 size={16} aria-hidden="true" /> Quitar
                  </button>
                </div>
              ) : (
                <label className="dropzone">
                  <ImagePlus size={24} aria-hidden="true" />
                  Elegir foto
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
                </label>
              )}
            </div>
          )}

          <div className="field">
            <label htmlFor="body">{photoMode ? 'Descripción de la foto (opcional)' : 'Tu parte de la historia'}</label>
            <textarea
              id="body"
              className="serif"
              rows={photoMode ? 3 : 9}
              value={body}
              maxLength={MAX + 100}
              aria-invalid={Boolean(errorMessage)}
              aria-describedby={errorMessage ? 'body-help body-error' : 'body-help'}
              onChange={(e) => {
                const text = e.target.value;
                setBody(text);
                if (!photoMode) actions.saveDraft(nodeId, text, parentId);
              }}
              placeholder={photoMode ? 'Qué se ve y por qué importa aquí' : '¿Qué pasa en este lugar?'}
            />
            <p id="body-help" className="help">
              <span>{!photoMode && length > 0 && (restored ? 'Recuperamos tu borrador.' : draftStatus)}</span>
              <span className={length > MAX ? 'over' : ''}>
                {length} / {MAX}
              </span>
            </p>
            {errorMessage && (
              <p className="error" role="alert" id="body-error">
                {errorMessage}
              </p>
            )}
          </div>

          <button type="submit" className="btn btn--primary btn--wide">
            {state.offline ? 'Guardar para enviar luego' : 'Publicar en el mapa'}
          </button>
        </form>
      )}
    </div>
  );
}
