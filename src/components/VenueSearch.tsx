import { useState, useEffect, useRef } from 'react';
import { MapPin, Search, Loader2, X } from 'lucide-react';

/**
 * Free venue/place search via OpenStreetMap Nominatim.
 * - No API key required.
 * - Usage policy: ≤1 request/second sustained, descriptive Accept-Language.
 * - Docs: https://nominatim.org/release-docs/latest/api/Search/
 *
 * Performance:
 * - 300ms debounce (was 650). Single-flight: in-flight request is aborted on
 *   each new keystroke so users always see fresh results, never stale ones.
 * - In-memory cache keyed by normalized query — re-typing a prefix is instant.
 *
 * Display:
 * - Primary line: short label (place name OR road + house number).
 * - Secondary line: "Suburb · Postcode" (or city + country fallback).
 * - On select, the input is set to the SHORT label (not the verbose
 *   1000-char display_name) and the full display_name is preserved for
 *   reference.
 */

interface NominatimAddress {
  amenity?: string;
  building?: string;
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state?: string;
  country?: string;
  country_code?: string;
  postcode?: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  class?: string;
  address?: NominatimAddress;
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

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const DEBOUNCE_MS = 300;
const CACHE_LIMIT = 50;

// Module-level cache survives re-mounts within a session
const cache = new Map<string, NominatimResult[]>();

/** Trim postcode to its trailing chunk (Swedish style: "164 43" → "43"). */
function shortPostcode(p?: string): string {
  if (!p) return '';
  const trimmed = p.trim();
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1] || trimmed;
}

/** Pick a place locality (suburb > city > town > village). */
function localityOf(a?: NominatimAddress): string {
  if (!a) return '';
  return a.suburb || a.neighbourhood || a.city || a.town || a.village || '';
}

/** Short primary label: prefer first segment of display_name (POI/road). */
function primaryLabel(r: NominatimResult): string {
  const a = r.address;
  if (a) {
    if (a.amenity) return a.amenity;
    if (a.building) return a.building;
    if (a.road) {
      return a.house_number ? `${a.road} ${a.house_number}` : a.road;
    }
  }
  return (r.display_name.split(',')[0] || 'Untitled').trim();
}

/** Short secondary label: locality + postcode tail, or city + country fallback. */
function secondaryLabel(r: NominatimResult): string {
  const a = r.address || {};
  const locality = localityOf(a);
  const post = shortPostcode(a.postcode);
  if (locality && post) return `${locality} ${post}`;
  if (locality && a.country) return `${locality}, ${a.country}`;
  if (a.city && a.country) return `${a.city}, ${a.country}`;
  // Fallback: middle parts of display_name
  const parts = r.display_name.split(',').map((s) => s.trim()).filter(Boolean);
  return parts.slice(1, 3).join(', ');
}

/** Combined short venue name to store: "Locality Postcode" (e.g. "Kista 43").
 *  Falls back to primary label only if locality+postcode aren't available. */
function combinedShortName(r: NominatimResult): string {
  const a = r.address || {};
  const locality = localityOf(a);
  const post = shortPostcode(a.postcode);
  if (locality && post) return `${locality} ${post}`;
  if (locality && a.country) return `${locality}, ${a.country}`;
  return primaryLabel(r);
}

export function VenueSearch({ value, onChange, onSelect, placeholder = 'e.g. Kista Sports Hall', className = '' }: Props) {
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortRef.current) abortRef.current.abort();

    const q = value.trim();
    if (!q || q.length < 3) {
      setResults([]);
      setLoading(false);
      return;
    }

    // Cache hit → instant
    const cacheKey = q.toLowerCase();
    const cached = cache.get(cacheKey);
    if (cached) {
      setResults(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const url = `${NOMINATIM_URL}?q=${encodeURIComponent(q)}&format=json&limit=6&addressdetails=1&dedupe=1`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { 'Accept-Language': navigator.language || 'en' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: NominatimResult[] = await res.json();
        const arr = Array.isArray(data) ? data : [];
        // Cache (LRU-ish: drop oldest when over limit)
        if (cache.size >= CACHE_LIMIT) {
          const firstKey = cache.keys().next().value;
          if (firstKey) cache.delete(firstKey);
        }
        cache.set(cacheKey, arr);
        setResults(arr);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('[VenueSearch] Nominatim error', err);
          setResults([]);
        }
      } finally {
        setLoading(false);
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

  const handleSelect = (r: NominatimResult) => {
    const shortName = combinedShortName(r);
    onChange(shortName);
    onSelect?.({
      name: shortName,
      lat: parseFloat(r.lat),
      lon: parseFloat(r.lon),
      fullAddress: r.display_name,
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

  return (
    <div ref={containerRef} className={`relative ${className}`}>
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
        />
        {loading ? (
          <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 animate-spin" />
        ) : value ? (
          <button type="button" onClick={handleClear} aria-label="Clear" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded">
            <X size={13} />
          </button>
        ) : null}
      </div>

      {showDropdown && results.length > 0 && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg max-h-72 overflow-y-auto">
          {results.map((r) => {
            const primary = primaryLabel(r);
            const secondary = secondaryLabel(r);
            return (
              <button
                key={r.place_id}
                type="button"
                onClick={() => handleSelect(r)}
                className="w-full text-left px-3 py-2 hover:bg-primary-50 dark:hover:bg-primary-900/20 border-b border-slate-100 dark:border-slate-700 last:border-b-0 flex items-center gap-2"
              >
                <MapPin size={13} className="text-slate-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">{primary}</div>
                  {secondary && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{secondary}</div>}
                </div>
              </button>
            );
          })}
          <div className="px-3 py-1 text-[10px] text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700">
            Powered by OpenStreetMap
          </div>
        </div>
      )}
    </div>
  );
}
