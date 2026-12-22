const API = "https://api.ellhome.ru";

/* Тот же сервер по IP-адресу. Прямой путь к нему у российских провайдеров
   обрывается, когда данных больше ~15 КБ, а VPN с раздельным туннелем пускает
   адреса .ru мимо себя. Адрес-IP под это правило не попадает и идёт через VPN. */
const LARGE_API = "https://164.92.149.12";
const LARGE_BYTES = 8000;
const PROBE_MS = 8000;
const LIVE_MS = 60000;

type Read<T> = (r: Response) => Promise<T>;

/** Оборванное соединение не даёт ошибки, а молча висит, поэтому срок
 *  ограничивает и чтение ответа. */
async function request<T>(base: string, path: string, init: RequestInit, ms: number, read: Read<T>): Promise<T> {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  const timer = window.setTimeout(stop, ms);
  if (init.signal?.aborted) stop();
  init.signal?.addEventListener("abort", stop);
  try {
    return await read(await fetch(`${base}${path}`, { ...init, signal: ctrl.signal }));
  } finally {
    window.clearTimeout(timer);
    init.signal?.removeEventListener("abort", stop);
  }
}

let live: Promise<string> | null = null;

/** Какой из двух путей к серверу сейчас отвечает: проверяем оба сразу.
 *  Помним минуту: за это время мог включиться VPN или смениться сеть. */
function liveBase(): Promise<string> {
  live ??= new Promise<string>((resolve, reject) => {
    let failed = 0;
    const bases = [API, LARGE_API];
    for (const base of bases) {
      request(base, "/fitness/health", { cache: "no-store" }, PROBE_MS, async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      }).then(() => {
        resolve(base);
        window.setTimeout(() => { live = null; }, LIVE_MS);
      }, (e) => {
        failed += 1;
        if (failed === bases.length) { live = null; reject(e); }
      });
    }
  });
  return live;
}

/** Запрос с большим телом или ответом. */
export function fetchLarge<T>(path: string, init: RequestInit, ms: number, read: Read<T>): Promise<T> {
  return request(LARGE_API, path, init, ms, read);
}

/** Обычный запрос. Если путь отвалился, следующий запрос выберет его заново;
 *  сразу повторяем только чтение: повтор POST мог бы выполниться дважды. */
export async function apiFetch<T>(path: string, init: RequestInit, ms: number, read: Read<T>): Promise<T> {
  if (typeof init.body === "string" && new Blob([init.body]).size > LARGE_BYTES) {
    return fetchLarge(path, init, ms, read);
  }
  const base = await liveBase();
  try {
    return await request(base, path, init, ms, read);
  } catch (e) {
    if (init.signal?.aborted) throw e;
    live = null;
    if (init.method) throw e;
    return request(await liveBase(), path, init, ms, read);
  }
}
