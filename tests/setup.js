/**
 * Browser stand-ins for running Kinnest's core modules under Node's test runner.
 * Import this first. Each test file runs in its own process, so every file
 * starts with empty storage and never touches a real browser's data.
 */

class MemoryStorage {
  #data = new Map();
  quota = Infinity; // set to a byte count to simulate a full browser store
  get length() { return this.#data.size; }
  key(i) { return [...this.#data.keys()][i] ?? null; }
  getItem(k) { return this.#data.has(k) ? this.#data.get(k) : null; }
  setItem(k, v) {
    const value = String(v);
    if (value.length > this.quota) {
      const error = new Error("The quota has been exceeded.");
      error.name = "QuotaExceededError";
      throw error;
    }
    this.#data.set(k, value);
  }
  removeItem(k) { this.#data.delete(k); }
  clear() { this.#data.clear(); }
}

globalThis.localStorage = new MemoryStorage();
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
