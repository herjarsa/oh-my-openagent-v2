import { isAbsolute, posix, relative, resolve, win32 } from "node:path"

function toDisplayPath(path: string): string {
	return path.replaceAll("\\", "/")
}

function isPosixAbsolutePath(path: string): boolean {
	return path.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(path)
}

function isWindowsAbsolutePath(path: string): boolean {
	return /^[A-Za-z]:[\\/]/.test(path)
}

function looksLikeFilePath(path: string): boolean {
	if (path.endsWith("/")) return true
	const lastSegment = path.split("/").pop() ?? ""
	return /\.[a-zA-Z0-9]+$/.test(lastSegment)
}

const FENCED_CODE_BLOCK = /(```[\s\S]*?```)/g

function isFencedCodeBlock(segment: string): boolean {
	return segment.startsWith("```")
}

// A reference inside a fenced code block is sample code, not a path to
// materialize. Rewriting `@solana/web3.js` in a TypeScript snippet turned the
// import specifier into an absolute path, so the served skill body stopped
// matching its source.
function resolveSegmentReferences(segment: string, normalizedBase: string): string {
	return segment.replace(
		/(?<![a-zA-Z0-9="\(])@([a-zA-Z0-9_-]+\/[a-zA-Z0-9_.\-\/]*)/g,
		(match, relativePath: string) => {
			if (!looksLikeFilePath(relativePath)) return match
			if (isWindowsAbsolutePath(normalizedBase)) {
				const resolvedPath = win32.resolve(normalizedBase, relativePath)
				const relativePathFromBase = win32.relative(normalizedBase, resolvedPath)
				if (relativePathFromBase.startsWith("..") || win32.isAbsolute(relativePathFromBase)) {
					return match
				}
				const displayPath = toDisplayPath(resolvedPath)
				return relativePath.endsWith("/") && !displayPath.endsWith("/")
					? `${displayPath}/`
					: displayPath
			}

			if (isPosixAbsolutePath(normalizedBase)) {
				const displayBase = toDisplayPath(normalizedBase)
				const resolvedPath = posix.resolve(displayBase, relativePath)
				const relativePathFromBase = posix.relative(displayBase, resolvedPath)
				if (relativePathFromBase.startsWith("..") || posix.isAbsolute(relativePathFromBase)) {
					return match
				}
				return relativePath.endsWith("/") && !resolvedPath.endsWith("/")
					? `${resolvedPath}/`
					: resolvedPath
			}

			const resolvedPath = resolve(normalizedBase, relativePath)
			const relativePathFromBase = relative(normalizedBase, resolvedPath)
			if (relativePathFromBase.startsWith("..") || isAbsolute(relativePathFromBase)) {
				return match
			}
			const displayPath = toDisplayPath(resolvedPath)
			return relativePath.endsWith("/") && !displayPath.endsWith("/")
				? `${displayPath}/`
				: displayPath
		}
	)
}

export function resolveSkillPathReferences(content: string, basePath: string): string {
	const normalizedBase = basePath.replace(/[\\/]$/, "")
	const segments = content.split(FENCED_CODE_BLOCK)
	return segments
		.map((segment) =>
			isFencedCodeBlock(segment) ? segment : resolveSegmentReferences(segment, normalizedBase)
		)
		.join("")
}
