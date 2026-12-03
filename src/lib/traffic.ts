export type TrafficLevel = 1 | 2 | 3;

export const TRAFFIC_LABEL: Record<TrafficLevel, string> = {
  1: 'fluido',
  2: 'moderado',
  3: 'congestionado',
};

/**
 * Simulated: the prototype has no traffic service. The level is derived from the
 * place id, so it stays the same between test sessions.
 */
export function trafficAt(nodeId: string): TrafficLevel {
  let sum = 0;
  for (const char of nodeId) sum += char.charCodeAt(0);
  return ((sum % 3) + 1) as TrafficLevel;
}
