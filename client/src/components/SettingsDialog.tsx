import { useEffect, useState } from 'react';
import Modal from './Modal';
import type { Preferences, UnitSystem } from '../types';

interface SettingsDialogProps {
  open: boolean;
  signedIn: boolean;
  preferences: Preferences;
  currentPlace: { name: string; lat: number; lon: number } | null;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (next: Preferences) => void;
}

export default function SettingsDialog({
  open,
  signedIn,
  preferences,
  currentPlace,
  saving,
  error,
  onClose,
  onSave,
}: SettingsDialogProps) {
  const [units, setUnits] = useState<UnitSystem>(preferences.unit_system);
  const [useCurrent, setUseCurrent] = useState(Boolean(preferences.default_city));

  useEffect(() => {
    if (open) {
      setUnits(preferences.unit_system);
      setUseCurrent(Boolean(preferences.default_city));
    }
  }, [open, preferences]);

  const save = () => {
    const place = useCurrent && currentPlace ? currentPlace : null;
    onSave({
      unit_system: units,
      default_city: place ? place.name : null,
      default_lat: place ? place.lat : null,
      default_lon: place ? place.lon : null,
    });
  };

  return (
    <Modal open={open} title="Preferences" description="Choose how the dashboard behaves for you." onClose={onClose}>
      <div className="form">
        <fieldset className="field field--radio">
          <legend>Temperature units</legend>
          <label>
            <input
              type="radio"
              name="units"
              value="metric"
              checked={units === 'metric'}
              onChange={() => setUnits('metric')}
            />
            <span>Celsius · km/h · km</span>
          </label>
          <label>
            <input
              type="radio"
              name="units"
              value="imperial"
              checked={units === 'imperial'}
              onChange={() => setUnits('imperial')}
            />
            <span>Fahrenheit · mph · miles</span>
          </label>
        </fieldset>

        <label className="field field--check">
          <input
            type="checkbox"
            checked={useCurrent}
            disabled={!currentPlace}
            onChange={(event) => setUseCurrent(event.target.checked)}
          />
          <span>
            Open this city by default
            {currentPlace ? <em> ({currentPlace.name})</em> : <em> — load a city first</em>}
          </span>
        </label>

        {!signedIn ? (
          <p className="notice notice--info">
            Preferences are saved in this browser. Sign in to store them with your account.
          </p>
        ) : null}
        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}

        <div className="form__actions">
          <button type="button" className="button button--ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="button button--primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
