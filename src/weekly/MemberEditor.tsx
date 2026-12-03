import { useId, useState, type FormEvent } from 'react';
import { Modal } from '../components/common/Modal';
import { checkName, directoryTiers, type Member } from './club';

export function MemberEditor({
  player,
  onClose,
  onSave,
}: {
  player?: Member;
  onClose: () => void;
  onSave: (value: Member) => Promise<void>;
}) {
  const formId = useId();
  const [name, setName] = useState(player?.name ?? '');
  const [tier, setTier] = useState(player?.tier ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave({ name: checkName(name), tier });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not save the player. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      isOpen
      size="sm"
      title={player ? 'Edit level for ' + player.name : 'New player'}
      footer={
        <div className="wk wk-editor-footer">
          <button
            type="button"
            className="wk-mini"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            className="wk-btn"
            disabled={busy || (player ? tier === player.tier : !name.trim())}
          >
            {busy ? 'Saving…' : player ? 'Save level' : 'Add player'}
          </button>
        </div>
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        id={formId}
        className="wk wk-form-sheet wk-member-form"
        onSubmit={submit}
      >
        <fieldset disabled={busy}>
          {!player && (
            <label className="wk-member-name">
              Player name
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <fieldset className="wk-choice-field">
            <legend>Skill level</legend>
            <div className="wk-member-levels">
              {directoryTiers.map((t) => (
                <label key={t.code}>
                  <input
                    type="radio"
                    name="skill-level"
                    aria-label={t.code ? t.code + ' · ' + t.name : t.name}
                    checked={tier === t.code}
                    onChange={() => setTier(t.code)}
                  />
                  <span>
                    {t.code && <b>{t.code} · </b>}
                    {t.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
