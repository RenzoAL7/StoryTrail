import { PanelHeading } from '../components/ui';
import { navigate } from '../lib/utils';
import { useStore } from '../state/store';
import type { ScanOutcome } from '../types';

const OUTCOMES: { value: ScanOutcome; label: string; help: string }[] = [
  { value: 'correcto', label: 'QR correcto', help: 'Abre el lugar elegido.' },
  { value: 'danado', label: 'QR dañado', help: 'No se puede leer; la persona debe escribir el código.' },
  { value: 'ajeno', label: 'QR ajeno', help: 'Un enlace que no es de StoryTrail.' },
];

/**
 * Hidden screen for whoever runs a usability session (open it with #/moderador).
 * Keeps the test controls out of the participant's view.
 */
export function ModeratorPanel({ onReset }: { onReset: () => void }) {
  const { state, actions, toast } = useStore();
  const { scan } = state;
  const scanNode = state.nodes.find((n) => n.id === scan.nodeId) ?? state.nodes[0];

  return (
    <div className="panel">
      <PanelHeading title="Moderador">
        <p className="muted">Solo para quien dirige la sesión. Los participantes no ven esta pantalla.</p>
      </PanelHeading>

      <fieldset className="field">
        <legend>Próximo escaneo en «Escanear»</legend>
        <div className="chips" role="group" aria-label="Resultado del escaneo">
          {OUTCOMES.map((o) => (
            <button
              key={o.value}
              className={scan.outcome === o.value ? 'chip is-on' : 'chip'}
              aria-pressed={scan.outcome === o.value}
              onClick={() => actions.setScan({ ...scan, outcome: o.value })}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="small muted">{OUTCOMES.find((o) => o.value === scan.outcome)?.help}</p>
      </fieldset>

      {scan.outcome !== 'ajeno' && (
        <div className="field">
          <label htmlFor="mod-node">Cartel del lugar</label>
          <select id="mod-node" className="select" value={scanNode?.id ?? ''} onChange={(e) => actions.setScan({ ...scan, nodeId: e.target.value })}>
            {state.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.place} ({n.qr})
              </option>
            ))}
          </select>
        </div>
      )}

      <label className="switch switch--test">
        <input type="checkbox" checked={state.offline} onChange={(e) => actions.setOffline(e.target.checked)} />
        <span>
          Simular que no hay señal
          <small className={state.offline ? 'switch__state is-on' : 'switch__state'}>
            {state.offline ? 'Activado: lo publicado queda pendiente hasta desactivarlo' : 'Desactivado'}
          </small>
        </span>
      </label>

      <label className="switch switch--test">
        <input type="checkbox" checked={state.hints} onChange={(e) => actions.setHints(e.target.checked)} />
        <span>
          Mostrar la sugerencia del mapa
          <small className={state.hints ? 'switch__state is-on' : 'switch__state'}>
            {state.hints ? 'Activada: explica qué significa el signo +' : 'Desactivada, para medir si los marcadores se entienden solos'}
          </small>
        </span>
      </label>

      <button
        className="btn btn--ghost btn--wide"
        onClick={() => {
          actions.reset();
          onReset();
          navigate('/');
          toast('Datos de ejemplo restaurados.');
        }}
      >
        Reiniciar para otra sesión de prueba
      </button>
      <p className="muted small">
        Reiniciar borra los aportes, borradores y visitas, y vuelve a tener señal. Conserva el escaneo y la sugerencia elegidos aquí.
      </p>
    </div>
  );
}
