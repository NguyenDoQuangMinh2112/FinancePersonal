import { useMutation } from '@tanstack/react-query';
import type { Appearance } from '@finmate/contracts';
import { applyAppearance, useCurrentAppearance } from '@/lib/appearance';
import { useAuth } from './auth-context';

/** Changes the look at once, then saves it to the account so it follows the user everywhere. */
export function useAppearance({ onError }: { onError?: () => void } = {}) {
  const { updateProfile } = useAuth();
  const appearance = useCurrentAppearance();
  const save = useMutation({
    mutationFn: (next: Appearance) => updateProfile({ appearance: next }),
    // One queue for the header button and Settings, so the last choice is also the last one saved.
    scope: { id: 'appearance' },
    onError,
  });

  const setAppearance = (next: Appearance) => {
    applyAppearance(next);
    save.mutate(next);
  };

  return { appearance, setAppearance, save };
}
