import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App (Increment 0 placeholder)', () => {
  it('renders the CoupleOS foundation screen', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Foundation ready' })).toBeInTheDocument();
    expect(screen.getByText(/CoupleOS · v0\.1\.0/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Module UI coming next' })).toBeDisabled();
  });
});
