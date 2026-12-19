import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { WORKSPACE_MARKERS } from "./workspace-markers.js";

/** Read-only tools accept out-of-cwd files, so cwd cannot bound this search; the fallback keeps the server scoped to the file's own directory. */
export function findWorkspaceRootOutsideContext(directory: string): string {
	const marked = nearestMarkedAncestor(directory);
	if (marked !== undefined) return marked;
	return realpathSync(nearestExistingAncestor(directory));
}

function samePath(left: string, right: string): boolean {
	return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

function nearestMarkedAncestor(directory: string): string | undefined {
	let current = resolve(directory);
	const tempRoot = resolve(tmpdir());
	for (;;) {
		if (existsSync(current) && WORKSPACE_MARKERS.some((marker) => existsSync(join(current, marker)))) {
			return realpathSync(current);
		}
		// Markers above the OS temp root (a stray package.json in the user profile, for
		// example) are not the workspace for a temp file; stop instead of escaping upward.
		if (samePath(current, tempRoot)) return undefined;
		const parent = dirname(current);
		if (parent === current) return undefined;
		current = parent;
	}
}

function nearestExistingAncestor(directory: string): string {
	let current = directory;
	while (!existsSync(current)) {
		const parent = dirname(current);
		if (parent === current) return current;
		current = parent;
	}
	return current;
}
