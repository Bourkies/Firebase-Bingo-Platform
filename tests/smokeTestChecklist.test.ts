import { describe, it, expect, beforeEach } from 'vitest';
import {
  QA_CHECKLIST_STORAGE_KEY,
  SMOKE_TEST_ITEMS,
  applyQaItemPatch,
  createEmptyQaChecklistState,
  formatQaMarkdownReport,
  loadQaChecklistState,
  saveQaChecklistState,
} from '../src/dev/smokeTestChecklist';

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key) {
      store.delete(key);
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

describe('Local QA Smoke Test Checklist (src/dev/smokeTestChecklist.ts)', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = makeMemoryStorage();
  });

  it('defines unique item IDs and uses only generic fictional names', () => {
    const ids = new Set<string>();
    const forbiddenTerms = [
      'krillion',
      "k'rillion",
      'plankton',
      'too clever',
      'schooler',
      'deep cut',
      'begin descent',
    ];

    for (const item of SMOKE_TEST_ITEMS) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      const haystack = `${item.section} ${item.title} ${item.instructions}`.toLowerCase();
      for (const term of forbiddenTerms) {
        expect(haystack).not.toContain(term);
      }
    }
  });

  it('clamps UX ratings to 1..5, persists to storage, and reloads cleanly', () => {
    let state = createEmptyQaChecklistState();
    state = applyQaItemPatch(
      state,
      SMOKE_TEST_ITEMS[0].id,
      { status: 'pass', rating: 9, notes: 'Crisp message!' },
      1000
    );
    expect(state.items[SMOKE_TEST_ITEMS[0].id].rating).toBe(5);

    state = applyQaItemPatch(
      state,
      SMOKE_TEST_ITEMS[1].id,
      { status: 'fail', rating: 0, notes: 'Overflow on narrow screen.' },
      2000
    );
    expect(state.items[SMOKE_TEST_ITEMS[1].id].rating).toBe(1);

    state = { ...state, generalNotes: 'Looks great overall.' };
    saveQaChecklistState(state, storage);
    expect(storage.getItem(QA_CHECKLIST_STORAGE_KEY)).not.toBeNull();

    const reloaded = loadQaChecklistState(storage);
    expect(reloaded.items[SMOKE_TEST_ITEMS[0].id]).toEqual({
      status: 'pass',
      rating: 5,
      notes: 'Crisp message!',
      updatedAt: 1000,
    });
    expect(reloaded.items[SMOKE_TEST_ITEMS[1].id].status).toBe('fail');
    expect(reloaded.generalNotes).toBe('Looks great overall.');

    // Invalid JSON falls back safely to empty state
    storage.setItem(QA_CHECKLIST_STORAGE_KEY, '{not-json');
    expect(loadQaChecklistState(storage)).toEqual(createEmptyQaChecklistState());
  });

  it('formats a compact Markdown report with summary counts, average UX rating, notes, and log health', () => {
    let state = createEmptyQaChecklistState();
    state = applyQaItemPatch(state, 'mb_captain_only_guard', {
      status: 'pass',
      notes: 'Blocked regular player properly.',
    });
    state = applyQaItemPatch(state, 'mb_spoiler_lock', {
      status: 'pass',
      rating: 4,
    });
    state = applyQaItemPatch(state, 'mb_standings_only', {
      status: 'fail',
      rating: 2,
      notes: 'Badge spacing felt tight on mobile.',
    });
    state = applyQaItemPatch(state, 'std_users_admin_name', {
      status: 'skip',
    });
    state = { ...state, generalNotes: 'Check dark mode contrast on HelpTips.' };

    const report = formatQaMarkdownReport(state, {
      activeEventId: 'event_expedition_race_test',
      errorCount: 0,
      warnCount: 1,
    });

    expect(report).toContain('### Local QA Smoke Test Report');
    expect(report).toContain(`2 Pass · 1 Fail · 1 Skip · ${SMOKE_TEST_ITEMS.length - 4} Pending`);
    expect(report).toContain('**Average UX Rating:** 3.0 / 5 (2 rated)');
    expect(report).toContain('**Active Event:** event_expedition_race_test');
    expect(report).toContain('**Dev Log Health:** 0 error(s), 1 warning(s)');
    expect(report).toContain('- [PASS] **Captain-only submission guard blocks regular players**');
    expect(report).toContain('  - Notes: Blocked regular player properly.');
    expect(report).toContain('- [FAIL] **Standings Only scoreboard stays spoiler-free** _(UX: 2/5)_');
    expect(report).toContain('- [SKIP] **Users hub is event-scoped with search-or-ID add & removal**');
    expect(report).toContain('#### Overall UX & Polish Notes');
    expect(report).toContain('Check dark mode contrast on HelpTips.');
  });
});
