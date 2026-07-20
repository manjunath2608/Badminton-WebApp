import { useState, type ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CategoryEditor } from '../CategoryEditor';
import type { CategoryConfig } from '../../types';

const defaultCourtNames = ['Court 1', 'Court 2', 'Court 3', 'Court 4'];

function renderEditor(initialCategories: CategoryConfig[], mode: ComponentProps<typeof CategoryEditor>['mode'] = 'settings') {
  function Harness() {
    const [categories, setCategories] = useState(initialCategories);
    return (
      <>
        <CategoryEditor
          categories={categories}
          onChange={setCategories}
          defaultCourtCount={4}
          defaultCourtNames={defaultCourtNames}
          mode={mode}
        />
        <output data-testid="categories">{JSON.stringify(categories)}</output>
      </>
    );
  }

  return render(<Harness />);
}

function currentCategories(): CategoryConfig[] {
  return JSON.parse(screen.getByTestId('categories').textContent || '[]') as CategoryConfig[];
}

describe('CategoryEditor', () => {
  afterEach(() => cleanup());

  it('keeps custom category court names while typing and after blur', () => {
    renderEditor([
      {
        id: 'cat-md',
        name: "Men's Doubles",
        isActive: true,
        numberOfCourts: 4,
        courtNames: defaultCourtNames,
      },
    ]);

    fireEvent.click(screen.getByLabelText("Men's Doubles category lane"));

    const courtNamesInput = screen.getByLabelText(/court names/i) as HTMLInputElement;
    fireEvent.focus(courtNamesInput);
    fireEvent.change(courtNamesInput, { target: { value: 'Court 6,' } });
    expect(courtNamesInput.value).toBe('Court 6,');

    fireEvent.change(courtNamesInput, { target: { value: 'Court 6, Court 7, Court 8, Court 9' } });
    expect(courtNamesInput.value).toBe('Court 6, Court 7, Court 8, Court 9');

    fireEvent.blur(courtNamesInput);

    expect((screen.getByLabelText(/court names/i) as HTMLInputElement).value).toBe('Court 6, Court 7, Court 8, Court 9');
    expect(currentCategories()[0].courtNames).toEqual(['Court 6', 'Court 7', 'Court 8', 'Court 9']);
  });

  it('preserves existing custom court names when the category court count changes', () => {
    renderEditor([
      {
        id: 'cat-md',
        name: "Men's Doubles",
        isActive: true,
        numberOfCourts: 2,
        courtNames: ['Court 6', 'Court 7'],
      },
    ]);

    fireEvent.click(screen.getByLabelText("Men's Doubles category lane"));

    const courtCountInput = screen.getByLabelText(/courts/i) as HTMLInputElement;
    fireEvent.change(courtCountInput, { target: { value: '4' } });

    expect((screen.getByLabelText(/court names/i) as HTMLInputElement).value).toBe('Court 6, Court 7, Court 3, Court 4');
    expect(currentCategories()[0].courtNames).toEqual(['Court 6', 'Court 7', 'Court 3', 'Court 4']);
  });

  it('keeps create mode focused on category lanes instead of detailed timing and rule settings', () => {
    renderEditor([
      {
        id: 'cat-md',
        name: "Men's Doubles",
        isActive: true,
        numberOfCourts: 4,
        courtNames: defaultCourtNames,
      },
    ], 'create');

    expect(screen.queryByLabelText(/start time/i)).toBeNull();
    expect(screen.queryByLabelText(/end time/i)).toBeNull();
    expect(screen.queryByText(/selected category rules/i)).toBeNull();

    fireEvent.click(screen.getByLabelText("Men's Doubles category lane"));

    expect(screen.queryByText(/selected category rules/i)).toBeNull();
    expect(screen.queryByLabelText(/court names/i)).toBeNull();
  });

  it('shows category timing and court controls only after selecting a lane in settings mode', () => {
    renderEditor([
      {
        id: 'cat-md',
        name: "Men's Doubles",
        isActive: true,
        numberOfCourts: 4,
        courtNames: defaultCourtNames,
      },
    ]);

    expect(screen.queryByLabelText(/start time/i)).toBeNull();
    expect(screen.queryByLabelText(/court names/i)).toBeNull();

    fireEvent.click(screen.getByLabelText("Men's Doubles category lane"));

    expect(screen.getByLabelText(/start time/i)).toBeTruthy();
    expect(screen.getByLabelText(/end time/i)).toBeTruthy();
    expect(screen.getByLabelText(/court names/i)).toBeTruthy();
  });
});
