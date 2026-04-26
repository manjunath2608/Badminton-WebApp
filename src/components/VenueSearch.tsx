import { useState, useEffect, useRef } from 'react';
import { MapPin, Search, Loader2, X } from 'lucide-react';

/**
 * Free venue/place search via OpenStreetMap Nominatim.
 * - No API key required.
 * - Usage policy: ≤1 request/second, descriptive User-Agent.
 * - Docs: https://nominatim.org/release-docs/latest/api/Search/
 */

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  class?: string;
  address?: {
    road?: string;
    city?: string;
    town?: string;
    village?: string;
    country?: string;
    postcode?: string;
  };
}

interface VenueSelection {
  name: string;
  lat?: number;
  lon?: number;
}

interface Props {
  value: string;
  onChange: (val: string) => void;
  onSelect?: (venue: VenueSelection) => void;
  placeholder?: string;
  className?: string;
}

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

export function VenueSearch({ value, onChange, onSelect, placeholder = 'e.g. Kista Sports Hall', className = '' }: Props) {
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Debounced fetch (≥600ms idle to respect Nominatim's 1 req/sec policy)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!value.trim() || value.trim().length < 3) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const url = `${NOMINATIM_URL}?q=${encodeURIComponent(value.trim())}&format=json&limit=5&addressdetails=1`;
        const res = await fetch(url, {
          headers: {
            // Nominatim asks for a descriptive User-Agent (note: in browser, we can't override User-Agent — Accept-Language is the practical hint)
            'Accept-Language': navigator.language || 'en',
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: NominatimResult[] = await res.json();
        setResults(Array.isArray(data) ? data : []);
      } catch (err) {
        console.warn('[VenueSearch] Nominatim error', err);
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 650);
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
    const name = r.display_name;
    onChange(name);
    onSelect?.({ name, lat: parseFloat(r.lat), lon: parseFloat(r.lon) });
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
          {results.map((r) => (
            <button
              key={r.place_id}
              type="button"
              onClick={() => handleSelect(r)}
              className="w-full text-left px-3 py-2.5 hover:bg-primary-50 dark:hover:bg-primary-900/20 border-b border-slate-100 dark:border-slate-700 last:border-b-0 flex items-start gap-2"
            >
              <MapPin size={13} className="text-slate-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm text-slate-800 dark:text-slate-200 line-clamp-2">{r.display_name}</div>
                {r.type && <div className="text-[10px] text-slate-400 dark:text-slate-500 capitalize">{r.type.replace(/_/g, ' ')}</div>}
              </div>
            </button>
          ))}
          <div className="px-3 py-1.5 text-[10px] text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700">
            Powered by OpenStreetMap · Free, no key required
          </div>
        </div>
      )}
    </div>
  );
}
