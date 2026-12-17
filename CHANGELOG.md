# Changelog

## 0.1.0

- First release. Node.js 18+, TypeScript types included, ESM and CommonJS builds, no runtime
  dependencies (uses the built-in `fetch`).
- Same API surface as the Python package (`maytapi` 0.1.1): `listPhones`, `status`, `screen`,
  `queue`, `sendText` (with `replyTo`), `sendMedia`, `checkPhones`, `getGroups`, `sendGroup`,
  `setWebhook`.
- `webhook.parse` returns typed `Message`, `Ack` or `Event` objects.
- `MaytapiError` and subclasses `AuthenticationError`, `NotFoundError`, `RateLimitError`,
  `MaytapiConnectionError`. Error messages are also read from `data.message`
  (e.g. `{"success": false, "data": {"message": "Lib not loaded", "code": "W05"}}` raises
  `MaytapiError("Lib not loaded (W05)")`), and `error.code` holds the Maytapi error code.
- The API token is never shown by `console.log`, `JSON.stringify` or error messages.
