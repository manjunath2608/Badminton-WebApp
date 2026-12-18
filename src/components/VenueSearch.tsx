import { useState, useEffect, useRef } from 'react';
import { MapPin, Search, Loader2, X } from 'lucide-react';

/**
 * Free venue / place search via Photon (komoot's OSM geocoder).
 *
 * Photon is purpose-built for typeahead: faster than Nominatim, no API
 * key, no rate-limit headaches. We previously used Nominatim which felt
 * sluggish for live typing.
 *   • Endpoint: https://photon.komoot.io/api/?q=...
 *   • Returns GeoJSON-ish features with name / street / housenumber /
 *     district / city / postcode / country.
 *
 * Performance:
 *   • 180ms debounce (Photon handles typeahead bursts cleanly)
 *   • Min 2 chars before firing
 *   • In-flight AbortController so each new keystroke cancels the
 *     previous request — no stale results
 *   • Module-level LRU cache (50 entries) — re-typing prefixes is instant
 *
 * Display & storage format:
 *   "Place name, Street House#, Suburb"  e.g.
 *   "Sollentuna Rackethall, Stubbhagsvägen 6, Sollentuna"
 */

interface PhotonProperties {
  osm_id?: number;
  osm_type?: string;
  osm_key?: string;
  osm_value?: string;
  type?: string;
  name?: string;
  street?: string;
  housenumber?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  countrycode?: string;
  postcode?: string;
}

interface PhotonFeature {
  geometry?: { type: 'Point'; coordinates: [number, number] };
  properties?: PhotonProperties;
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

interface VenueSelection {
  name: string;
  lat?: number;
  lon?: number;
  fullAddress?: string;
}

interface Props {
  value: string;
  onChange: (val: string) => void;
  onSelect?: (venue: VenueSelection) => void;
  placeholder?: string;
  className?: string;
}

const PHOTON_URL = 'https://photon.komoot.io/api/';
const DEBOUNCE_MS = 180;
const MIN_QUERY = 2;
const CACHE_LIMIT = 50;

// Module-level cache survives re-mounts within a session
const cache = new Map<string, PhotonFeature[]>();

/** Pick the best locality name (district > city > county). */
function localityOf(p?: PhotonProperties): string {
  if (!p) return '';
  return p.district || p.city || p.county || '';
}

/** Build the bold / primary line: place name, OR street + house number, OR locality. */
function primaryLabel(p?: PhotonProperties): string {
  if (!p) return 'Untitled';
  if (p.name) return p.name;
  if (p.street) return p.housenumber ? `${p.street} ${p.housenumber}` : p.street;
  return localityOf(p) || 'Untitled';
}

/** Build the muted secondary line: street + house, then locality + country. */
function secondaryLabel(p?: PhotonProperties): string {
  if (!p) return '';
  const parts: string[] = [];
  // If primary already used street, skip it here — show locality instead
  if (p.name && p.street) {
    parts.push(p.housenumber ? `${p.street} ${p.housenumber}` : p.street);
  }
  const loc = localityOf(p);
  if (loc) parts.push(loc);
  if (p.postcode && parts.length === 0) parts.push(p.postcode);
  return parts.join(', ');
}

/** Combined address used as the saved venue name:
 *  "Place, Street House#, Suburb" — drops parts that aren't available. */
function combinedAddress(p?: PhotonProperties): string {
  if (!p) return '';
  const parts: string[] = [];
  if (p.name) parts.push(p.name);
  if (p.street) parts.push(p.housenumber ? `${p.street} ${p.housenumber}` : p.street);
  const loc = localityOf(p);
  if (loc && (!p.name || !loc.toLowerCase().includes(p.name.toLowerCase()))) parts.push(loc);
  return parts.join(', ');
}

export function VenueSearch({ value, onChange, onSelect, placeholder = 'e.g. Kista Sports Hall', className = '' }: Props) {
  const [results, setResults] = useState<PhotonFeature[]>([]);
  const [resultsQuery, setResultsQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortRef.current) abortRef.current.abort();

    const q = value.trim();
    if (!q || q.length < MIN_QUERY) {
      return;
    }

    // Cache hit → rendered instantly from cache below; no fetch needed.
    if (cache.has(q.toLowerCase())) {
      return;
    }

    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const lang = (navigator.language || 'en').split('-')[0];
        const url = `${PHOTON_URL}?q=${encodeURIComponent(q)}&limit=6&lang=${encodeURIComponent(lang)}`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: PhotonResponse = await res.json();
        const features = Array.isArray(data?.features) ? data.features : [];
        // LRU eviction
        if (cache.size >= CACHE_LIMIT) {
          const firstKey = cache.keys().next().value;
          if (firstKey) cache.delete(firstKey);
        }
        cache.set(q.toLowerCase(), features);
        setResults(features);
        setResultsQuery(q);
      } catch (err: unknown) {
        if ((err as { name?: string } | null)?.name !== 'AbortError') {
          console.warn('[VenueSearch] Photon error', err);
          setResults([]);
          setResultsQuery(q);
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value]);

  // Close dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSelect = (f: PhotonFeature) => {
    const p = f.properties;
    const formatted = combinedAddress(p);
    const [lon, lat] = f.geometry?.coordinates || [];
    onChange(formatted);
    onSelect?.({
      name: formatted,
      lat: typeof lat === 'number' ? lat : undefined,
      lon: typeof lon === 'number' ? lon : undefined,
      fullAddress: formatted,
    });
    setShowDropdown(false);
    setResults([]);
  };

  const handleClear = () => {
    onChange('');
    onSelect?.({ name: '' });
    setResults([]);
    inputRef.current?.focus();
  };

  const listboxId = 'venue-search-listbox';
  // Short queries never show stale results/spinner (derived, not effect-reset).
  const queryActive = value.trim().length >= MIN_QUERY;
  const cachedResults = queryActive ? cache.get(value.trim().toLowerCase()) : undefined;
  const visibleResults = queryActive ? cachedResults ?? results : [];
  const visibleLoading = queryActive && !cachedResults && resultsQuery !== value.trim();
  const dropdownOpen = showDropdown && visibleResults.length > 0;

  return (
    <div ref={containerRef} className={`relative ${dropdownOpen ? 'z-40' : 'z-10'} ${className}`}>
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none" />
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => { onChange(e.target.value); setShowDropdown(true); }}
          onFocus={() => setShowDropdown(true)}
          placeholder={placeholder}
          className="w-full pl-9 pr-9 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100"
          autoComplete="off"
          role="combobox"
          aria-label="Venue search"
          aria-autocomplete="list"
          aria-expanded={dropdownOpen}
          aria-controls={listboxId}
          aria-busy={visibleLoading || undefined}
        />
        {visibleLoading ? (
          <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 animate-spin" aria-hidden="true" />
        ) : value ? (
          <button type="button" onClick={handleClear} aria-label="Clear venue" className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:text-slate-300">
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {dropdownOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Venue suggestions"
          className="absolute z-50 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-lg border border-white/70 bg-white/95 shadow-2xl shadow-slate-950/20 backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95"
        >
          {visibleResults.map((f, idx) => {
            const p = f.properties;
            const primary = primaryLabel(p);
            const secondary = secondaryLabel(p);
            const fullLabel = secondary ? `${primary}, ${secondary}` : primary;
            return (
              <button
                key={`${p?.osm_id}-${idx}`}
                type="button"
                role="option"
                aria-selected={false}
                aria-label={fullLabel}
                onClick={() => handleSelect(f)}
                className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-primary-50 dark:border-slate-700 dark:hover:bg-primary-900/20"
              >
                <MapPin size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">{primary}</div>
                  {secondary && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{secondary}</div>}
                </div>
              </button>
            );
          })}
          <div className="border-t border-slate-100 bg-slate-50/90 px-3 py-1 text-[10px] text-slate-400 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-500">
            Powered by Photon · OpenStreetMap
          </div>
        </div>
      )}
    </div>
  );
}
