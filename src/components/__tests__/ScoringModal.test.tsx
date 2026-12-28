import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ScoringModal } from '../ScoringModal';
import type { SetScore } from '../../types';

const emptySet = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });

function makeProps(overrides: Partial<React.ComponentProps<typeof ScoringModal>> = {}) {
  return {
    isOpen: true,
    onClose: vi.fn(),
    pair1Name: 'Smashers',
    pair2Name: 'Drop Shots',
    sets: [emptySet(), emptySet(), emptySet()],
    setSets: vi.fn(),
    hasKillGame: false,
    killGamePoints: undefined,
    configuredSetCount: 2,
    showKillGame: false,
    activeSetIndex: 0,
    setActiveSetIndex: vi.fn(),
    incrementScore: vi.fn(),
    onSave: vi.fn(),
    scoreErrors: [] as string[],
    ...overrides,
  };
}

describe('ScoringModal', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders nothing when closed', () => {
    render(<ScoringModal {...makeProps({ isOpen: false })} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders both team names and the configured number of sets', () => {
    render(<ScoringModal {...makeProps()} />);
    expect(screen.getByText('Smashers')).toBeTruthy();
    expect(screen.getByText('Drop Shots')).toBeTruthy();
    // Two regular sets, no kill game
    expect(screen.getByText('Set 1')).toBeTruthy();
    expect(screen.getByText('Set 2')).toBeTruthy();
    expect(screen.queryByText(/KILL GAME/)).toBeNull();
  });

  it('hides kill-game row when configured but not yet shown (sets not tied 1-1)', () => {
    render(
      <ScoringModal
        {...makeProps({ hasKillGame: true, killGamePoints: 5, configuredSetCount: 3, showKillGame: false })}
      />,
    );
    expect(screen.queryByText(/KILL GAME/)).toBeNull();
    // Hint to user is shown instead
    expect(screen.getByText(/Tiebreaker game appears when sets are tied/)).toBeTruthy();
  });

  it('shows kill-game row when showKillGame is true', () => {
    render(
      <ScoringModal
        {...makeProps({ hasKillGame: true, killGamePoints: 5, configuredSetCount: 3, showKillGame: true })}
      />,
    );
    expect(screen.getByText(/KILL GAME/)).toBeTruthy();
    expect(screen.getByText(/First to 5/)).toBeTruthy();
  });

  it('best of 3 shows all three plain sets even when a stale kill-game value is passed down', () => {
    render(
      <ScoringModal
        {...makeProps({ hasKillGame: false, killGamePoints: 3, configuredSetCount: 3, showKillGame: false })}
      />,
    );
    expect(screen.getByText('Set 1')).toBeTruthy();
    expect(screen.getByText('Set 2')).toBeTruthy();
    expect(screen.getByText('Set 3')).toBeTruthy();
    expect(screen.queryByText(/KILL GAME/)).toBeNull();
    expect(screen.queryByText(/First to 3/)).toBeNull();
    expect(screen.queryByText(/Tiebreaker game appears/)).toBeNull();
    expect(screen.getByLabelText('Smashers Set 3 points')).toBeTruthy();
  });

  it('exposes labelled +/- buttons and number inputs for screen readers', () => {
    render(<ScoringModal {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Increase Smashers Set 1 score/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Decrease Drop Shots Set 2 score/i })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Smashers Set 1 points/i })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Drop Shots Set 2 points/i })).toBeTruthy();
  });

  it('calls incrementScore with correct args when +/- pressed', () => {
    const incrementScore = vi.fn();
    render(<ScoringModal {...makeProps({ incrementScore })} />);
    fireEvent.click(screen.getByRole('button', { name: /Increase Smashers Set 1 score/i }));
    expect(incrementScore).toHaveBeenCalledWith(0, 'pair1', 1);
    fireEvent.click(screen.getByRole('button', { name: /Decrease Drop Shots Set 2 score/i }));
    expect(incrementScore).toHaveBeenCalledWith(1, 'pair2', -1);
  });

  it('renders validation errors inside an alert region', () => {
    render(<ScoringModal {...makeProps({ scoreErrors: ['Set 1 is incomplete'] })} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Set 1 is incomplete');
  });

  it('Save and Cancel buttons fire their callbacks', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<ScoringModal {...makeProps({ onSave, onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save Score' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows Save & Next only when a next match callback is available', () => {
    const onSaveAndNext = vi.fn();
    const { rerender } = render(<ScoringModal {...makeProps()} />);
    expect(screen.queryByRole('button', { name: 'Save & Next' })).toBeNull();

    rerender(<ScoringModal {...makeProps({ onSaveAndNext, hasNextMatch: true })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save & Next' }));
    expect(onSaveAndNext).toHaveBeenCalledTimes(1);
  });

  it('blocks save actions when a score conflict warning is active', () => {
    const onSave = vi.fn();
    const onSaveAndNext = vi.fn();
    render(
      <ScoringModal
        {...makeProps({
          onSave,
          onSaveAndNext,
          hasNextMatch: true,
          saveDisabled: true,
          conflictWarning: 'This match changed on another device.',
        })}
      />,
    );

    expect(screen.getByText(/changed on another device/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save Score' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Save & Next' }).hasAttribute('disabled')).toBe(true);
  });

  it('offers "Save progress" only when the page supports it, and calls it without finishing the match', () => {
    const onSave = vi.fn();
    const onSaveProgress = vi.fn();
    const { rerender } = render(<ScoringModal {...makeProps({ onSave })} />);
    expect(screen.queryByTestId('save-progress')).toBeNull();

    rerender(<ScoringModal {...makeProps({ onSave, onSaveProgress })} />);
    fireEvent.click(screen.getByTestId('save-progress'));
    expect(onSaveProgress).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Undo last point is disabled until a point is scored, then reverts it', () => {
    const setSets = vi.fn();
    const setActiveSetIndex = vi.fn();
    const before = [emptySet(), emptySet(), emptySet()];
    const after = [{ pair1Points: 1, pair2Points: 0, isComplete: false }, emptySet(), emptySet()];
    const props = makeProps({ sets: before, setSets, setActiveSetIndex });
    const { rerender } = render(<ScoringModal {...props} />);
    expect(screen.getByTestId('undo-last-point').hasAttribute('disabled')).toBe(true);

    rerender(<ScoringModal {...props} sets={after} />);
    const undo = screen.getByTestId('undo-last-point');
    expect(undo.hasAttribute('disabled')).toBe(false);
    fireEvent.click(undo);
    expect(setSets).toHaveBeenCalledWith(before);
    expect(setActiveSetIndex).toHaveBeenCalledWith(0);
  });

  it('Undo un-completes a set the last point finished and returns to that set', () => {
    const setSets = vi.fn();
    const setActiveSetIndex = vi.fn();
    const before = [{ pair1Points: 20, pair2Points: 18, isComplete: false }, emptySet(), emptySet()];
    const after = [{ pair1Points: 21, pair2Points: 18, isComplete: true }, emptySet(), emptySet()];
    const props = makeProps({ sets: before, setSets, setActiveSetIndex, activeSetIndex: 0 });
    const { rerender } = render(<ScoringModal {...props} />);
    // Parent auto-advances to set 2 when the point completes set 1.
    rerender(<ScoringModal {...props} sets={after} activeSetIndex={1} />);
    fireEvent.click(screen.getByTestId('undo-last-point'));
    expect(setSets).toHaveBeenCalledWith(before);
    expect(setActiveSetIndex).toHaveBeenCalledWith(0);
  });

  it('Undo history does not cross into the next match (Save & Next)', () => {
    const before = [emptySet(), emptySet(), emptySet()];
    const after = [{ pair1Points: 5, pair2Points: 3, isComplete: false }, emptySet(), emptySet()];
    const props = makeProps({ sets: before });
    const { rerender } = render(<ScoringModal {...props} />);
    rerender(<ScoringModal {...props} sets={after} />);
    expect(screen.getByTestId('undo-last-point').hasAttribute('disabled')).toBe(false);
    rerender(<ScoringModal {...props} sets={before} pair1Name="Aces" pair2Name="Nets" />);
    expect(screen.getByTestId('undo-last-point').hasAttribute('disabled')).toBe(true);
  });

  it('disables Save progress while a score conflict warning is active', () => {
    render(<ScoringModal {...makeProps({ onSaveProgress: vi.fn(), saveDisabled: true })} />);
    expect(screen.getByTestId('save-progress').hasAttribute('disabled')).toBe(true);
  });
});
