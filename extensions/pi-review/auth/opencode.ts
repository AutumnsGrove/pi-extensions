/**
 * OpenCode Go review-key guidance.
 *
 * Go inference accepts workspace service keys (`oc_sk_…`), not Console session
 * tokens. The Console only creates those from a browser session: a CLI or app
 * device sign-in is refused with `client_session_refused` ("A CLI or app sign-in
 * can't create API keys"). So the installer cannot mint a per-repository key
 * itself; it opens the Console's service-account page, names the key to create,
 * and stores the pasted key as the repository secret.
 */

import { consoleServiceAccountsUrl } from "../../opencode-go/oauth.ts";

/** Console page where a browser session creates the per-repository key. */
export function opencodeConsoleUrl(): string {
	return consoleServiceAccountsUrl();
}

/** What to tell the user before prompting for the key. */
export function opencodeKeyInstructions(keyName: string): string {
	return `Create a Go API key named ${keyName} in the OpenCode Console (Service accounts → pi → new key), then paste it here.`;
}
