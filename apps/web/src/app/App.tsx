import { APP_NAME, APP_VERSION } from '@coupleos/contracts';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Increment 0 placeholder screen. It proves the design tokens, fonts and shadcn/ui
 * button setup compile and render; real routes replace it in Increments 1-2.
 */
export function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-16">
      <section className="w-full max-w-md rounded-card border border-border bg-card p-8 shadow-card">
        <div className="flex items-center gap-3">
          <div
            aria-hidden="true"
            className="flex size-11 items-center justify-center rounded-inner bg-navy-950 font-display text-lg font-bold text-white"
          >
            C
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-tertiary">
              {APP_NAME} · v{APP_VERSION}
            </p>
            <h1 className="font-display text-[28px] font-bold leading-9 tracking-[-0.02em]">
              Foundation ready
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-5 text-text-secondary">
          The monorepo, shared contracts, design tokens and API health check are in place. Couple
          Space onboarding and product modules arrive in the next increments.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-inner border border-border bg-surface-subtle p-4">
          <CheckCircle2 aria-hidden="true" className="size-5 text-success" />
          <span className="text-sm font-medium text-text-primary">Design system tokens loaded</span>
          <Button type="button" variant="secondary" size="sm" className="ml-auto" disabled>
            Module UI coming next
          </Button>
        </div>
      </section>
    </main>
  );
}
