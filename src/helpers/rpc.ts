/**
 * Promise-based WebSocket send/receive helper.
 *
 * The Clearnode can send unsolicited messages (assets, balance updates, etc.)
 * at any time. This helper correlates a request to its response by matching
 * the expected RPC method name in the response.
 */

import type WebSocket from "ws";

/**
 * Send a message over WebSocket and wait for a response matching the expected method.
 *
 * @param ws - An open WebSocket connection
 * @param message - The serialized Nitro RPC message to send
 * @param expectedMethod - The RPC method name to look for in the response
 * @param timeoutMs - How long to wait before giving up (default: 10s)
 * @returns The raw response string
 */
export function sendAndWait(
  ws: WebSocket,
  message: string,
  expectedMethod: string,
  timeoutMs = 10_000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.removeEventListener("message", handler);
      reject(new Error(`Timed out waiting for '${expectedMethod}' response`));
    }, timeoutMs);

    function handler(event: WebSocket.MessageEvent) {
      const raw = String(event.data);

      // Nitro RPC responses are JSON objects with a "res" array.
      // The method name is at index 1 of that array: { res: [id, method, params] }
      // Also check for error responses that might be related to our request.
      try {
        const parsed = JSON.parse(raw);
        const msg = parsed.res || parsed.req;
        if (msg) {
          const method = msg[1];
          // Check if this is an error response
          if (method === "error") {
            clearTimeout(timeout);
            ws.removeEventListener("message", handler);
            reject(new Error(`RPC error: ${JSON.stringify(msg[2])}`));
            return;
          }
          if (method !== expectedMethod) {
            return; // Not the response we're waiting for
          }
        } else {
          return;
        }
      } catch {
        return;
      }

      clearTimeout(timeout);
      ws.removeEventListener("message", handler);
      resolve(raw);
    }

    ws.addEventListener("message", handler);
    ws.send(message);
  });
}
