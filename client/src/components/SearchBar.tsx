import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api';
import { placeLabel } from '../lib/format';
import type { CitySuggestion } from '../types';

interface SearchBarProps {
  onSelect: (city: CitySuggestion) => void;
  onSubmitText: (query: string) => void;
  onUseMyLocation: () => void;
  busy?: boolean;
}

export default function SearchBar({ onSelect, onSubmitText, onUseMyLocation, busy = false }: SearchBarProps) {
  const [value, setValue] = useState('');
  const [suggestions, setSuggestions] = useState<CitySuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  useEffect(() => {
    const query = value.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setLoading(false);
      setError(null);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const { results } = await api.searchCities(query);
        if (cancelled) return;
        setSuggestions(results);
        setActiveIndex(results.length > 0 ? 0 : -1);
        setOpen(true);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setSuggestions([]);
        setError(err instanceof Error ? err.message : 'Could not load city suggestions.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value]);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const choose = (city: CitySuggestion) => {
    setValue(placeLabel({ name: city.name, country: city.country }));
    setOpen(false);
    setSuggestions([]);
    onSelect(city);
  };

  const submit = () => {
    const query = value.trim();
    if (!query) return;
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      choose(suggestions[activeIndex]);
      return;
    }
    setOpen(false);
    onSubmitText(query);
  };

  return (
    <div className="search" ref={containerRef}>
      <div className="search__field">
        <svg className="search__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Search for a city"
          placeholder="Search a city, e.g. Bengaluru"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((index) => Math.max(index - 1, 0));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
          disabled={busy}
        />
        <button type="button" className="search__submit" onClick={submit} disabled={busy || !value.trim()}>
          {busy ? 'Loading…' : 'Search'}
        </button>
        <button
          type="button"
          className="search__locate"
          onClick={onUseMyLocation}
          title="Use my current location"
          aria-label="Use my current location"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <circle cx="12" cy="12" r="3.2" fill="currentColor" />
            <circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {open && (loading || suggestions.length > 0 || error) ? (
        <ul className="search__results" id={listId} role="listbox" aria-label="City suggestions">
          {loading ? <li className="search__status">Searching…</li> : null}
          {error ? <li className="search__status search__status--error">{error}</li> : null}
          {!loading && !error
            ? suggestions.map((city, index) => (
                <li key={`${city.name}-${city.lat}-${city.lon}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`search__option${index === activeIndex ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(city)}
                  >
                    <span className="search__option-name">{city.name}</span>
                    <span className="search__option-meta">
                      {[city.state, city.country].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              ))
            : null}
          {!loading && !error && suggestions.length === 0 && value.trim().length >= 2 ? (
            <li className="search__status">No matching cities. Try another spelling.</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
