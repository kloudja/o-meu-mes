export async function readJsonSafe<T = Record<string, unknown>>(
  response: Response,
  fallbackMessage = 'Não foi possível ler a resposta do servidor. Tenta novamente.',
): Promise<T> {
  const text = await response.text();
  if (!text.trim()) {
    if (response.ok) return {} as T;
    throw new Error(fallbackMessage);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(fallbackMessage);
  }
}
