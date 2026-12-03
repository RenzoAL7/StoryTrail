import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { FEATURES } from '../config';
import { TRAFFIC_LABEL, trafficAt } from '../lib/traffic';
import type { TrafficLevel } from '../lib/traffic';
import { LIMA_BOUNDS, ME_POSITION } from '../lib/utils';
import type { Genre, LatLng, Story, StoryNode } from '../types';

const ICONS = {
  ficcion: '<path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="m2 2 7.6 7.6"/>',
  leyenda: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  recuerdo: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  recomendacion: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2 2 9.3l6.9-1z"/>',
  open: '<path d="M12 5v14M5 12h14"/>',
  done: '<path d="M20 6 9 17l-5-5"/>',
};

const PIN_SIZE = 44;
const PIN_RADIUS = PIN_SIZE / 2;

interface StoryPin {
  node: StoryNode;
  genre: Genre;
  summary: string;
  description: string;
  count: number;
  pixel: L.Point;
}

function groupNearbyPins(pins: StoryPin[]): StoryPin[][] {
  const remaining = [...pins];
  const groups: StoryPin[][] = [];
  while (remaining.length > 0) {
    const group = remaining.splice(0, 1);
    // Include neighbours of every pin already in the group, including newly added pins.
    for (const { pixel } of group) {
      for (let i = remaining.length - 1; i >= 0; i--) {
        const other = remaining[i].pixel;
        if (Math.abs(pixel.x - other.x) < PIN_RADIUS && Math.abs(pixel.y - other.y) < PIN_RADIUS) {
          group.push(...remaining.splice(i, 1));
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

function svg(inner: string): string {
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

const CAR = '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5M3 12h18"/>';

/** Small tag under a marker. Level shows as number of bars too, not only color. */
function trafficBadge(level?: TrafficLevel) {
  if (!level) return '';
  return `<span class="pin__traffic pin__traffic--${level}" aria-hidden="true">${svg(CAR)}${'<i></i>'.repeat(level)}</span>`;
}

function pinIcon(genre: Genre, opts: { open: boolean; visited: boolean; selected: boolean; count: number; traffic?: TrafficLevel }) {
  const glyph = opts.visited ? ICONS.done : opts.open ? ICONS.open : ICONS[genre];
  const classes = ['pin', `pin--${genre}`, opts.open && 'is-open', opts.visited && 'is-visited', opts.selected && 'is-selected']
    .filter(Boolean)
    .join(' ');
  const count = opts.count > 1 ? `<span class="pin__count" aria-hidden="true">${opts.count}</span>` : '';
  return L.divIcon({
    className: 'pin-wrap',
    html: `<span class="${classes}"><span class="pin__glyph">${svg(glyph)}</span></span>${count}${trafficBadge(opts.traffic)}`,
    iconSize: [PIN_SIZE, PIN_SIZE],
    iconAnchor: [PIN_RADIUS, PIN_RADIUS],
  });
}

function nearbyIcon(count: number, selected: boolean, traffic?: TrafficLevel) {
  return L.divIcon({
    className: 'pin-wrap',
    html: `<span class="pin pin--nearby${selected ? ' is-selected' : ''}" aria-hidden="true">${count}</span>${trafficBadge(traffic)}`,
    iconSize: [PIN_SIZE, PIN_SIZE],
    iconAnchor: [PIN_RADIUS, PIN_RADIUS],
  });
}

function draftIcon(label: string) {
  return L.divIcon({
    className: 'pin-wrap',
    html: `<span class="pin pin--draft"><span class="pin__glyph"><b>${label}</b></span></span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

export interface MapDraft {
  points: LatLng[];
  /** A single point can be fine-tuned by dragging. */
  draggable: boolean;
}

interface Props {
  nodes: StoryNode[];
  stories: Story[];
  chapterCount: Record<string, number>;
  visited: Set<string>;
  selectedId?: string;
  activeStoryId?: string;
  focus?: LatLng[];
  draft?: MapDraft;
  placing: boolean;
  showTraffic: boolean;
  /** Pixels of map hidden by the bottom sheet on phones, so focused pins stay visible. */
  bottomInset: number;
  onNodeClick: (id: string) => void;
  onMapClick: (p: LatLng) => void;
  onDraftMove: (p: LatLng) => void;
  mapRef: React.RefObject<L.Map | null>;
}

export function StoryMap(props: Props) {
  const { nodes, stories, chapterCount, visited, selectedId, activeStoryId, focus, draft, placing, showTraffic, bottomInset, mapRef } = props;
  const el = useRef<HTMLDivElement>(null);
  const layers = useRef<{ routes: L.LayerGroup; pins: L.LayerGroup; draft: L.LayerGroup } | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, {
      center: [-12.098, -77.031],
      zoom: 13,
      minZoom: 11,
      maxBounds: [
        [LIMA_BOUNDS.south, LIMA_BOUNDS.west],
        [LIMA_BOUNDS.north, LIMA_BOUNDS.east],
      ],
      zoomControl: false,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const me = L.divIcon({ className: 'me-dot', iconSize: [18, 18], iconAnchor: [9, 9] });
    L.marker([ME_POSITION.lat, ME_POSITION.lng], { icon: me, interactive: false, keyboard: false }).addTo(map);

    layers.current = {
      routes: L.layerGroup().addTo(map),
      pins: L.layerGroup().addTo(map),
      draft: L.layerGroup().addTo(map),
    };
    map.on('click', (e: L.LeafletMouseEvent) => latest.current.onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng }));
    mapRef.current = map;

    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(el.current);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [mapRef]);

  useEffect(() => {
    const group = layers.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.routes.clearLayers();

    for (const story of FEATURES.routes ? stories : []) {
      const stops = nodes.filter((n) => n.storyId === story.id).sort((a, b) => a.order - b.order);
      if (stops.length < 2) continue;
      const active = story.id === activeStoryId;
      const line = stops.map((n) => [n.lat, n.lng] as [number, number]);
      if (active) L.polyline(line, { color: '#FAF6EE', weight: 9, opacity: 0.9, interactive: false }).addTo(group.routes);
      L.polyline(line, {
        className: `trail trail--${story.genre}`,
        weight: active ? 4 : 2.5,
        opacity: active ? 1 : 0.55,
        dashArray: active ? undefined : '2 7',
        lineCap: 'round',
        interactive: false,
      }).addTo(group.routes);
    }

    const mobileInset = () => window.matchMedia('(max-width: 860px)').matches ? latest.current.bottomInset : 0;

    const addPin = (marker: L.Marker, label: string, activate: (byKeyboard: boolean) => void) => {
      marker.on('click', () => activate(false));
      marker.addTo(group.pins);
      const element = marker.getElement();
      element?.setAttribute('aria-label', label);
      element?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) activate(true);
      });
      element?.addEventListener('focus', () => {
        const bottom = mobileInset() + PIN_RADIUS;
        const top = 68;
        if (map.getSize().y > top + bottom) {
          map.panInside(marker.getLatLng(), {
            paddingTopLeft: [PIN_RADIUS, top],
            paddingBottomRight: [PIN_RADIUS, bottom],
            animate: false,
          });
        }
      });
    };

    const renderPins = () => {
      group.pins.clearLayers();
      const pins: StoryPin[] = [];
      for (const node of nodes) {
        const story = stories.find((s) => s.id === node.storyId);
        if (!story) continue;
        const count = chapterCount[node.id] ?? 0;
        const summary = count === 0 ? `${story.title} (parada abierta)` : story.title;
        pins.push({ node, genre: story.genre, summary, description: `${node.place}: ${summary}`, count, pixel: map.project(node) });
      }

      for (const nearby of groupNearbyPins(pins)) {
        const active = nearby.find((pin) => pin.node.id === selectedId);
        const { node, genre, description, count } = active ?? nearby[0];
        const single = nearby.length === 1;
        // A group of places shows its worst level.
        const traffic = showTraffic ? (Math.max(...nearby.map((pin) => trafficAt(pin.node.id))) as TrafficLevel) : undefined;
        const text = single ? description : `${nearby.length} lugares cercanos: ${nearby.map((pin) => pin.description).join('; ')}`;
        const label = traffic ? `${text}. Tráfico ${TRAFFIC_LABEL[traffic]} (simulado)` : text;
        const icon = single
          ? pinIcon(genre, { open: count === 0, visited: visited.has(node.id), selected: Boolean(active), count, traffic })
          : nearbyIcon(nearby.length, Boolean(active), traffic);
        const marker = L.marker(node, { icon, title: label, alt: label, autoPanOnFocus: false, riseOnHover: true, zIndexOffset: active ? 1000 : 0 });

        if (single) {
          addPin(marker, label, () => latest.current.onNodeClick(node.id));
          continue;
        }

        const chooser = document.createElement('div');
        const heading = document.createElement('strong');
        heading.textContent = 'Elige un lugar';
        const list = document.createElement('ul');
        list.className = 'map-choices';
        chooser.append(heading, list);
        let restoreFocus = false;
        const popup = L.popup({ offset: [0, -PIN_RADIUS], maxWidth: 240 }, marker).setLatLng(node).setContent(chooser);

        for (const pin of nearby) {
          const row = document.createElement('li');
          const link = document.createElement('a');
          const content = document.createElement('span');
          const place = document.createElement('strong');
          const summary = document.createElement('small');
          place.textContent = pin.node.place;
          summary.textContent = pin.summary;
          content.className = 'row__main';
          content.append(place, summary);
          link.className = 'row';
          link.href = `#/n/${pin.node.id}`;
          link.append(content);
          link.addEventListener('click', (event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            restoreFocus = false;
            popup.close();
            latest.current.onNodeClick(pin.node.id);
          });
          row.append(link);
          list.append(row);
        }

        addPin(marker, label, (byKeyboard) => {
          if (latest.current.placing) return;
          restoreFocus = byKeyboard;
          popup.options.autoPanPaddingBottomRight = [12, mobileInset() + 12];
          popup.openOn(map);
          marker.getElement()?.setAttribute('aria-expanded', 'true');
          if (byKeyboard) list.querySelector('a')?.focus({ preventScroll: true });
        });
        marker.getElement()?.setAttribute('aria-expanded', 'false');
        marker.on('remove', () => popup.close());
        marker.on('popupclose', () => {
          marker.getElement()?.setAttribute('aria-expanded', 'false');
          if (restoreFocus) marker.getElement()?.focus({ preventScroll: true });
        });
        chooser.addEventListener('keydown', (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          popup.close();
        });
      }
    };

    renderPins();
    map.on('zoomend', renderPins);
    return () => { map.off('zoomend', renderPins); };
  }, [nodes, stories, chapterCount, visited, selectedId, activeStoryId, placing, showTraffic, mapRef]);

  useEffect(() => {
    const group = layers.current;
    if (!group) return;
    group.draft.clearLayers();
    if (!draft || draft.points.length === 0) return;
    if (draft.points.length > 1) {
      L.polyline(draft.points.map((p) => [p.lat, p.lng] as [number, number]), {
        className: 'trail trail--draft',
        weight: 4,
        dashArray: '8 8',
        interactive: false,
      }).addTo(group.draft);
    }
    draft.points.forEach((p, i) => {
      const marker = L.marker([p.lat, p.lng], {
        icon: draftIcon(String(i + 1)),
        draggable: draft.draggable,
        title: draft.draggable ? 'Arrastra para ajustar la ubicación' : `Parada ${i + 1}`,
        zIndexOffset: 2000,
      });
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        latest.current.onDraftMove({ lat: pos.lat, lng: pos.lng });
      });
      marker.addTo(group.draft);
    });
  }, [draft]);

  const focusKey = focus?.map((p) => `${p.lat},${p.lng}`).join('|');
  /** View the person had before a place was opened, restored when they go back. */
  const viewBeforeFocus = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!focus || focus.length === 0) {
      const previous = viewBeforeFocus.current;
      viewBeforeFocus.current = null;
      if (previous) map.flyTo(previous.center, previous.zoom, { duration: 0.6 });
      return;
    }
    // Moving from one place to another keeps the first saved view.
    viewBeforeFocus.current ??= { center: map.getCenter(), zoom: map.getZoom() };
    // The sheet animates to its new size, so use the target inset instead of measuring it.
    const sheet = window.matchMedia('(max-width: 860px)').matches ? bottomInset : 0;
    map.flyToBounds(L.latLngBounds(focus.map((p) => [p.lat, p.lng] as [number, number])), {
      paddingTopLeft: [40, 90],
      paddingBottomRight: [40, sheet + 40],
      maxZoom: 15,
      duration: 0.6,
    });
    // focusKey captures the value of `focus`; the array identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, bottomInset, mapRef]);

  return <div ref={el} className={placing ? 'map is-placing' : 'map'} role="application" aria-label="Mapa de historias de Lima" />;
}
