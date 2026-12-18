import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../src/i18n';
import {
  buildAnonymousTelemetryPayload,
  flushTelemetryIfConsented,
  getTelemetryConsent,
  recordCrashStack,
  resetAnalytics,
  setTelemetryConsent,
  trackAnalytic,
} from '../src/sim/Analytics';
import { mountTelemetryConsentModal } from '../src/ui/pve/TelemetryConsentModal';

function makeDoc(): Document {
  const els = new Map<string, Record<string, unknown>>();
  const docObj: Record<string, unknown> = {};
  const doc = docObj as unknown as Document;
  const makeEl = (tag: string): Record<string, unknown> => {
    const el: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      dataset: {},
      textContent: '',
      children: [] as Record<string, unknown>[],
      parentNode: null,
      ownerDocument: doc,
      listeners: {} as Record<string, Array<() => void>>,
      appendChild(c: Record<string, unknown>) {
        c.parentNode = el;
        (el.children as Record<string, unknown>[]).push(c);
        if (c.id) els.set(String(c.id), c);
        return c;
      },
      append(...nodes: Record<string, unknown>[]) {
        for (const n of nodes) (el.appendChild as (c: unknown) => void)(n);
      },
      replaceChildren(...nodes: Record<string, unknown>[]) {
        el.children = [];
        for (const n of nodes) (el.appendChild as (c: unknown) => void)(n);
      },
      removeChild(c: Record<string, unknown>) {
        const arr = el.children as Record<string, unknown>[];
        const i = arr.indexOf(c);
        if (i >= 0) arr.splice(i, 1);
      },
      addEventListener(ev: string, fn: () => void) {
        const l = el.listeners as Record<string, Array<() => void>>;
        (l[ev] ??= []).push(fn);
      },
      click() {
        const l = el.listeners as Record<string, Array<() => void>>;
        for (const fn of l.click ?? []) fn();
      },
      querySelector(sel: string) {
        const m = /\[data-screen-id="([^"]+)"\]/.exec(sel);
        if (!m) return null;
        return (el.children as Array<{ dataset?: Record<string, string> }>).find((c) => c.dataset?.screenId === m[1]) ?? null;
      },
    };
    return el;
  };
  Object.assign(docObj, {
    body: makeEl('body'),
    getElementById: (id: string) => els.get(id) ?? null,
    createElement: (tag: string) => makeEl(tag),
  });
  return doc;
}

afterEach(() => {
  setTelemetryConsent('undecided');
  setLocale('zh');
  resetAnalytics();
});

describe('S44 Opt-in Anonymous Telemetry & Crash Reporting', () => {
  it('sends 0 network requests when undecided or opted out and transmits sanitized summary only when opted in', async () => {
    let fetchCalls = 0;
    const mockFetch = (async () => {
      fetchCalls++;
      return { ok: true } as Response;
    }) as unknown as typeof fetch;

    trackAnalytic('pve_kill', { dmg: 120 });
    const crash = recordCrashStack(new Error('Failure in C:\\Users\\player\\secret\\file.ts'));
    expect(crash.message).not.toContain('player');
    expect(crash.message).toContain('<path>');

    // Undecided -> 0 network requests
    expect(getTelemetryConsent()).toBe('undecided');
    const r0 = await flushTelemetryIfConsented('https://telemetry.example/v1', mockFetch);
    expect(r0.sent).toBe(false);
    expect(fetchCalls).toBe(0);

    // Opted out -> 0 network requests
    setTelemetryConsent('opted_out');
    const r1 = await flushTelemetryIfConsented('https://telemetry.example/v1', mockFetch);
    expect(r1.sent).toBe(false);
    expect(fetchCalls).toBe(0);

    // Opted in -> sends anonymized summary
    setTelemetryConsent('opted_in');
    const r2 = await flushTelemetryIfConsented('https://telemetry.example/v1', mockFetch);
    expect(r2.sent).toBe(true);
    expect(fetchCalls).toBe(1);
    expect(buildAnonymousTelemetryPayload().schema).toBe('xuantie_telemetry_v1');
  });

  it('mounts TelemetryConsentModal and toggles consent on user button click', () => {
    const doc = makeDoc();
    let accepted: boolean | null = null;
    const h = mountTelemetryConsentModal({
      onDecision: (a) => { accepted = a; },
      doc,
    });
    const root = doc.getElementById('ui-root') as unknown as {
      children: Array<{ children: Array<{ dataset?: Record<string, string>; click?: () => void }> }>;
    };
    const decline = root.children[0].children.find((c) => c.dataset?.action === 'telemetry-decline')!;
    decline.click!();
    expect(accepted).toBe(false);
    expect(getTelemetryConsent()).toBe('opted_out');
    h.unmount();
  });
});
