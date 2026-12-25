import axios, { type AxiosInstance, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

/*
 * Short-lived, shared cache for GET requests.
 * - Opening a page you saw in the last few seconds shows its data instantly instead of asking the (distant) server again.
 * - Identical requests made at the same moment share one network call.
 * - Any POST / PUT / PATCH / DELETE (a save, login, logout, role switch) clears everything, so you never see your own change missing.
 * - File downloads (blob responses) are never cached.
 */
const TTL_MS = 25_000;
const MAX_ENTRIES = 300;
const store = new Map<string, { at: number; promise: Promise<AxiosResponse> }>();

export function clearReadCache() {
  store.clear();
}

export function withReadCache(instance: AxiosInstance): AxiosInstance {
  const send = axios.getAdapter(instance.defaults.adapter ?? axios.defaults.adapter);
  instance.defaults.adapter = (config: InternalAxiosRequestConfig) => {
    const method = (config.method ?? 'get').toLowerCase();
    if (method !== 'get') {
      store.clear();
      return send(config).finally(() => store.clear());
    }
    if (config.responseType === 'blob' || config.responseType === 'arraybuffer') return send(config);

    const key = axios.getUri(config);
    const hit = store.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.promise.then((response) => ({ ...response, config }));

    const entry = { at: Number.POSITIVE_INFINITY, promise: send(config) };
    if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
    store.set(key, entry);
    entry.promise.then(() => { entry.at = Date.now(); }, () => { if (store.get(key) === entry) store.delete(key); });
    return entry.promise;
  };
  return instance;
}
