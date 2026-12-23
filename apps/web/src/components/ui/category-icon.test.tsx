import { DEFAULT_CATEGORY_SEEDS } from '@finmate/contracts';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CategoryIcon } from './category-icon';

describe('CategoryIcon', () => {
  it.each(DEFAULT_CATEGORY_SEEDS.map((seed) => seed.icon))(
    'draws the seeded icon name "%s" as an icon, never as text',
    (name) => {
      const { container } = render(<CategoryIcon icon={name} />);
      const svg = container.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).not.toHaveClass('lucide-circle-dot');
      expect(container).not.toHaveTextContent(name);
    },
  );

  it('keeps an emoji the user typed and falls back to circle-dot for unknown names', () => {
    const emoji = render(<CategoryIcon icon="🍔" />);
    expect(emoji.container).toHaveTextContent('🍔');
    expect(emoji.container.querySelector('svg')).toBeNull();

    for (const name of ['rocket', 'constructor']) {
      const unknown = render(<CategoryIcon icon={name} />);
      expect(unknown.container.querySelector('svg')).toHaveClass('lucide-circle-dot');
      expect(unknown.container).not.toHaveTextContent(name);
    }
  });
});
