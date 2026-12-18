/**
 * OpenCode Go Console sign-in.
 *
 * Go inference is served by `https://opencode.ai/zen/go/v1`, which accepts a
 * workspace **service key** (`oc_sk_…`), not a Console session token. The
 * Console only creates keys from a first-party browser session: a CLI or app
 * device sign-in is refused with `client_session_refused` ("A CLI or app sign-in
 * can't create API keys"). So the login opens the Console's account keys page,
 * asks for a key name this machine can recognise, and stores the key the user
 * creates there as pi's api-key credential.
 */

import { spawn } from "node:child_process";
import type { ApiKeyCredential, ProviderAuthInteraction } from "@earendil-works/pi-ai";
import { defaultKeyName, resolveServer } from "./config.ts";

/** Open a URL in the system browser; returns false when it could not be launched. */
export function openExternalUrl(url: string): boolean {
	try {
		if (process.platform === "darwin") {
			spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
			return true;
		}
		if (process.platform === "win32") {
			spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
			return true;
		}
		spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
		return true;
	} catch {
		return false;
	}
}

/**
 * Console page where a browser session creates an API key. The UI is an app at
 * `/console` and its keys page lives at `/account` (Personal API keys → Add API
 * key); `/api/...` URLs are JSON endpoints, not browser pages.
 */
export function consoleKeysUrl(server: string = resolveServer()): string {
	return `${server.replace(/\/+$/, "")}/account`;
}

export interface ConnectOptions {
	keyName?: string;
	server?: string;
	/** Test seam: skip launching the browser. */
	openBrowser?: boolean;
}

/**
 * Native `/login opencode-go` flow: show where to create a Go API key, then
 * store the pasted key as pi's api-key credential.
 */
export async function connectOpenCodeGo(
	interaction: ProviderAuthInteraction,
	options: ConnectOptions = {}
): Promise<ApiKeyCredential> {
	const keyName = options.keyName ?? defaultKeyName();
	const url = consoleKeysUrl(options.server);
	interaction.signal.throwIfAborted();
	interaction.notify({
		type: "info",
		message: `Create a Go API key named ${keyName} in the OpenCode Console (Personal API keys → Add API key), then paste it here.`,
		links: [{ url, label: "OpenCode Console — API keys" }],
	});
	if (options.openBrowser !== false) openExternalUrl(url);

	const input = await interaction.prompt({
		type: "secret",
		message: "Paste the OpenCode Go API key",
		placeholder: "oc_sk_…",
		signal: interaction.signal,
	});
	interaction.signal.throwIfAborted();
	const key = input.trim();
	if (!key) throw new Error("No OpenCode Go API key was pasted.");
	return { type: "api_key", key };
}
