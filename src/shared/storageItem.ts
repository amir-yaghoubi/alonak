/**
 * The slices of a `@wxt-dev/storage` item that modules depend on, so tests can pass
 * an in-memory stand-in. A real `defineItem` result satisfies all of them.
 */

/** Read the current value. */
export interface ReadItem<T> {
  getValue(): Promise<T>;
}

/** Read and replace the value. */
export interface StorageItem<T> extends ReadItem<T> {
  setValue(value: T): Promise<void>;
}

/** Read the value and follow its changes; `watch` returns the stop function. */
export interface Watchable<T> extends ReadItem<T> {
  watch(cb: (value: T) => void): () => void;
}
