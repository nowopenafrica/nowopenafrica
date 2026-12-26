/**
 * What to tell somebody when `supabase.functions.invoke` fails.
 *
 * invoke() reports every refusal as "non-2xx status code" and keeps the
 * function's own explanation (no credits, busy, not yours) in error.context.
 */
export async function functionErrorMessage(e: unknown, fallback: string): Promise<string> {
  if (!(e instanceof Error)) return fallback;
  if (e.name === 'FunctionsFetchError') {
    return 'Could not reach the service. Check your connection and try again.';
  }
  const context = (e as { context?: unknown }).context;
  if (!(context instanceof Response)) return e.message || fallback;
  try {
    const body = await context.clone().json() as { error?: unknown; message?: unknown };
    const said = body?.error ?? body?.message;
    return typeof said === 'string' && said ? said : fallback;
  } catch {
    return fallback;
  }
}
