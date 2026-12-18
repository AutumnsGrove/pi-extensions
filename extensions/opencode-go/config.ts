import { hostname } from "node:os";

/** OpenCode Console origin, provider id, and the service account key convention. */
export const PROVIDER_ID = "opencode-go";
export const DEFAULT_SERVER = "https://opencode.ai/console";
/** Service account that conventionally owns the keys this extension uses. */
export const SERVICE_ACCOUNT_NAME = "pi";

/** Console origin. `OPENCODE_CONSOLE_SERVER` mirrors the upstream env override. */
export function resolveServer(override?: string): string {
	const raw = override ?? process.env.OPENCODE_CONSOLE_SERVER ?? DEFAULT_SERVER;
	return raw.replace(/\/+$/, "");
}

/** Per-machine key name, so a key is easy to spot and revoke per host. */
export function defaultKeyName(): string {
	const host = (hostname().split(".")[0] ?? "cli").replace(/[^A-Za-z0-9_-]/g, "-");
	return `pi-${host}`.slice(0, 60);
}
