import { ExternalLink, MapPin } from 'lucide-react';

interface Props {
  lat?: number;
  lon?: number;
  name?: string;
  /** Map zoom width radius in degrees — smaller is more zoomed in */
  delta?: number;
  className?: string;
}

/**
 * Embed a small OpenStreetMap preview iframe.
 * Free, no API key, OSM-compliant. For a richer interactive map,
 * we can later swap to react-leaflet without changing this component's API.
 */
export function VenueMap({ lat, lon, name, delta = 0.005, className = '' }: Props) {
  if (lat === undefined || lon === undefined) return null;
  const minLon = lon - delta;
  const maxLon = lon + delta;
  const minLat = lat - delta;
  const maxLat = lat + delta;
  const bbox = `${minLon},${minLat},${maxLon},${maxLat}`;
  const embedSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`;
  const externalSrc = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
  const directionsSrc = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

  return (
    <div className={`rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 ${className}`}>
      <iframe
        title={name ? `Map of ${name}` : 'Venue map'}
        src={embedSrc}
        className="w-full h-44 border-0"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
      <div className="flex items-center justify-between gap-2 p-2.5 text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700">
        <div className="flex items-center gap-1.5 min-w-0">
          <MapPin size={12} className="shrink-0" />
          <span className="truncate">{name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`}</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <a href={directionsSrc} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
            Directions <ExternalLink size={11} />
          </a>
          <a href={externalSrc} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
            Open <ExternalLink size={11} />
          </a>
        </div>
      </div>
    </div>
  );
}
