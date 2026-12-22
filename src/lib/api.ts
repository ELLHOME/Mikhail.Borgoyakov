export const API = "https://api.ellhome.ru";

/* Тот же сервер по IP-адресу. Прямой путь к нему у российских провайдеров
   обрывается, когда данных больше ~15 КБ, а VPN с раздельным туннелем пускает
   адреса .ru мимо себя. Адрес-IP под это правило не попадает и идёт через VPN. */
const LARGE_API = "https://164.92.149.12";
const LARGE_BYTES = 8000;

export function apiFor(body: string): string {
  return new Blob([body]).size > LARGE_BYTES ? LARGE_API : API;
}

/** Запрос с большим телом или ответом. Оборванное соединение не даёт ошибки,
 *  а молча висит, поэтому срок ограничивает и чтение ответа. */
export async function fetchLarge<T>(
  path: string, init: RequestInit, ms: number, read: (r: Response) => Promise<T>,
): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    return await read(await fetch(`${LARGE_API}${path}`, { ...init, signal: ctrl.signal }));
  } finally {
    window.clearTimeout(timer);
  }
}
