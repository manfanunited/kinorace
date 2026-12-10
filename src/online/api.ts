export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, data?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, data === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error('Не удалось подключиться к серверу. Проверь, что API запущен.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new ApiError(response.status, result?.error || 'Сервер игры недоступен.');
  }
  return result as T;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить действие.';
}
