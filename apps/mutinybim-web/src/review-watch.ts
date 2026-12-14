/** Both hops accept only a live, positive stream. Include connection time in
 * the deadline and clear displayed data even if a pending read never settles. */
export async function watchReview(
  controller: AbortController,
  open: (signal: AbortSignal) => Promise<Response>,
  pulse: () => void | Promise<void>,
  lost: () => void,
): Promise<void> {
  const { signal } = controller;
  if (signal.aborted) return;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let deadline = Date.now() + 30_000;
  function stop() {
    if (!signal.aborted) {
      controller.abort();
      lost();
    }
  }
  let timer = setTimeout(stop, 30_000);
  function cancel() {
    clearTimeout(timer);
    void reader?.cancel().catch(() => {});
  }
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const response = await open(signal);
    if (signal.aborted || response.status !== 200 || !response.body ||
        response.headers.get("content-type")?.split(";")[0]?.trim() !== "application/octet-stream") {
      void response.body?.cancel().catch(() => {});
      return;
    }
    reader = response.body.getReader();
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (signal.aborted || done || Date.now() >= deadline || !value.length || !value.every(byte => byte === 1)) break;
      deadline = Date.now() + 30_000;
      clearTimeout(timer);
      timer = setTimeout(stop, 30_000);
      await pulse();
    }
  } catch {
    // A refusal, transport failure or stale target all end this view.
  } finally {
    stop();
  }
}
