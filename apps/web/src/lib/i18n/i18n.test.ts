/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { en } from './en';

const sources = import.meta.glob<string>(['../../**/*.{ts,tsx}', '!../../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort();

describe('English dictionary', () => {
  it('has an entry for every text passed to tr()', () => {
    const missing = new Set<string>();
    for (const source of Object.values(sources)) {
      for (const [, literal = ''] of source.matchAll(/(?<![\w.])tr\(\s*'((?:[^'\\\n]|\\.)*)'/g)) {
        const key = literal.replace(/\\(.)/g, (_, char) => (char === 'n' ? '\n' : char));
        if (!(key in en)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('keeps the same placeholders in both languages', () => {
    const different = Object.entries(en).filter(
      ([vi, english]) => placeholders(vi).join() !== placeholders(english).join(),
    );
    expect(different).toEqual([]);
  });
});
