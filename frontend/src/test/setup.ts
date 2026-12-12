import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';

/**
 * Node 25+ defines its own global `localStorage`, which hides jsdom's and is
 * unusable without `--localstorage-file`. Tests get a simple in-memory Storage.
 */
class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, String(value));
  }
}

for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { value: new MemoryStorage(), configurable: true, writable: true });
  Object.defineProperty(window, name, { value: globalThis[name], configurable: true, writable: true });
}

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});
