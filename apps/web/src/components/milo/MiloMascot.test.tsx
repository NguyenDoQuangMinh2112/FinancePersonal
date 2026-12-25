import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MiloMascot } from './MiloMascot';
import { MILO_ALT_TEXT, MILO_IMAGES, MILO_MOODS } from './milo-images';

describe('MILO_IMAGES', () => {
  it('maps every lowercase mood key to its exact uppercase WebP asset', () => {
    expect(MILO_MOODS).toHaveLength(12);
    expect(Object.keys(MILO_IMAGES)).toEqual([...MILO_MOODS]);

    for (const mood of MILO_MOODS) {
      expect(MILO_IMAGES[mood]).toBe(`/milo/${mood.toUpperCase()}.webp`);
    }
  });

  it('points at .webp files that exist on disk (no leftover .png references)', async () => {
    const { existsSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const publicDir = resolve(process.cwd(), 'public');
    const assets = [...Object.values(MILO_IMAGES), '/milo/AVATAR.webp', '/milo/RUNNING.webp'];
    for (const asset of assets) {
      expect(asset.endsWith('.webp'), asset).toBe(true);
      expect(existsSync(resolve(publicDir, asset.slice(1))), asset).toBe(true);
    }
  });
});

describe('MiloMascot', () => {
  it.each(MILO_MOODS)('renders the %s mood image', (mood) => {
    const { container } = render(<MiloMascot mood={mood} />);
    const image = screen.getByRole('img', { name: MILO_ALT_TEXT[mood] });

    expect(image).toHaveAttribute('src', MILO_IMAGES[mood]);
    expect(container.querySelector('[data-milo-mood]')).toHaveAttribute('data-milo-mood', mood);
  });

  it('sizes the figure and keeps it still on hover', () => {
    const { container } = render(<MiloMascot mood="happy" size="xl" />);
    const figure = container.querySelector('[data-slot="milo-figure"]');

    expect(figure).toHaveClass('size-44');
    expect(figure).not.toHaveClass('hover:scale-105');
  });

  it('makes a gesture unless it is asked to stay still', () => {
    const { rerender } = render(<MiloMascot mood="happy" />);
    expect(screen.getByRole('img')).toHaveClass('milo-gesture');

    rerender(<MiloMascot mood="happy" still />);
    expect(screen.getByRole('img')).not.toHaveClass('milo-gesture');
  });

  it('renders a CoupleOS speech bubble only when copy is provided', () => {
    const { rerender, container } = render(<MiloMascot mood="warning" speechBubble="  " />);

    expect(container.querySelector('[data-slot="milo-speech-bubble"]')).not.toBeInTheDocument();

    rerender(<MiloMascot mood="warning" speechBubble="Cẩn thận nhé!" />);
    const bubble = container.querySelector('[data-slot="milo-speech-bubble"]');

    expect(bubble).toHaveTextContent('Cẩn thận nhé!');
    expect(bubble).toHaveClass('bg-surface-subtle', 'text-navy-950');
  });

  it('formats multi-line markdown-style copy into readable bullets and bold text', () => {
    const { container } = render(
      <MiloMascot
        mood="celebration"
        speechBubble={
          'Các ngày lễ sắp tới:\n- **Đêm Giáng sinh** — 24/12\n• **Giáng sinh** — 25/12'
        }
        speechBubbleClassName="max-w-[420px]"
      />,
    );
    const bubble = container.querySelector('[data-slot="milo-speech-bubble"]');

    expect(bubble).toHaveClass('max-w-[420px]');
    expect(bubble).not.toHaveTextContent('**');
    expect(bubble?.querySelectorAll('[data-slot="milo-speech-bullet"]')).toHaveLength(2);
    expect(bubble?.querySelector('strong')).toHaveTextContent('Đêm Giáng sinh');
    expect(bubble).toHaveTextContent('Đêm Giáng sinh — 24/12');
  });
});
