import { useState } from 'react';
import { Modal } from '../components/common/Modal';
import type { Member } from './club';

export function MemberStatusDialog({
  player,
  onSave,
  onClose,
}: {
  player: Member;
  onSave: (value: Member) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const restoring = player.removed;
  const action = restoring ? 'Restore player' : 'Remove player';

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const member = { name: player.name, tier: player.tier };
      await onSave(restoring ? member : { ...member, removed: true });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not update this player. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      size="sm"
      title={(restoring ? 'Restore ' : 'Remove ') + player.name + '?'}
      onClose={() => {
        if (!busy) onClose();
      }}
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
            type="button"
            className={'wk-btn' + (restoring ? '' : ' wk-confirm-remove')}
            disabled={busy}
            onClick={submit}
          >
            {busy ? 'Saving…' : action}
          </button>
        </div>
      }
    >
      <p>
        {restoring
          ? player.name +
            ' will appear in the directory and signup suggestions again with their previous level.'
          : player.name +
            ' will leave the directory and signup suggestions. Existing bookings, attendance and prepaid credit stay on record. You can restore this player later.'}
      </p>
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
