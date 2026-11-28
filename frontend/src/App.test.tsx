import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { App } from './App';

vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string) => {
    if (url.includes('/courses')) {
      return {
        ok: true,
        json: async () => ({ success: true, data: { courses: [] } }),
      };
    }

    if (url.includes('/exercises/stats')) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            stats: { courseCount: 0, unitCount: 0, lessonCount: 0, exerciseCount: 0 },
          },
        }),
      };
    }

    return {
      ok: true,
      json: async () => ({ success: true, data: { items: [] } }),
    };
  }),
);

describe('App', () => {
  it('renders dashboard heading', async () => {
    render(<App />);
    expect(await screen.findByText('PDFAssess Exercise Library')).toBeInTheDocument();
  });
});