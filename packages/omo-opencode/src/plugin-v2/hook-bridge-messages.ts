/**
 * V1 <-> V2 message translation for the session `context` bridge.
 *
 * V1 message transforms (`experimental.chat.messages.transform`) receive
 * `{ info, parts }` and are handed live objects: they EDIT what they are given
 * and occasionally push new entries. The ECC intent router is the second kind
 * of editor — it appends its `ECC_ROUTE` directive to the last user message —
 * so a bridge that only reads the appended tail throws away every edit. The
 * host, in turn, speaks V2 `Message` records: `{ id?, role, content[] }` where
 * `content` mixes text with media, tool-call, tool-result and reasoning parts.
 *
 * This module is the pure half of that bridge. `buildMessageViews` projects the
 * V2 transcript into the V1 shape (with the ids the router requires, and only
 * the text parts it can understand, so no non-text part is ever flattened
 * away); `applyMessageViews` writes the transforms' result back onto the V2
 * content, preserving every part the transform did not touch.
 */

type TextPart = { type: "text"; text: string }

export type V1MessageView = {
  info: { id: string; sessionID: string; role: string }
  parts: TextPart[]
}

export type MessageViewBinding = {
  /** Content indices of the text parts, in the order the view exposes them. */
  readonly textIndices: readonly number[]
}

export type ApplyOutcome = { readonly edited: number; readonly added: number }

type V2MessageLike = { id?: unknown; role?: unknown; content?: unknown }

function textOf(part: unknown): string | null {
  if (part === null || typeof part !== "object") return null
  const rec = part as { type?: unknown; text?: unknown }
  if (rec.type !== "text" || typeof rec.text !== "string") return null
  return rec.text
}

function roleOf(message: V2MessageLike, fallback: string): string {
  return typeof message.role === "string" && message.role.length > 0 ? message.role : fallback
}

/**
 * The router drops the whole turn unless `info.id` is a non-empty string, and
 * V2 message ids are optional. Synthesize a stable per-position id so an
 * id-less transcript still routes instead of silently skipping.
 */
function idOf(message: V2MessageLike, index: number): string {
  return typeof message.id === "string" && message.id.length > 0 ? message.id : `msg_v2_bridge_${index}`
}

export function buildMessageViews(
  sessionID: string,
  messages: readonly unknown[],
): { views: V1MessageView[]; bindings: MessageViewBinding[] } {
  const views: V1MessageView[] = []
  const bindings: MessageViewBinding[] = []
  messages.forEach((raw, index) => {
    const message = (raw ?? {}) as V2MessageLike
    const content = Array.isArray(message.content) ? (message.content as unknown[]) : []
    const textIndices: number[] = []
    const parts: TextPart[] = []
    content.forEach((part, partIndex) => {
      const text = textOf(part)
      if (text === null) return
      textIndices.push(partIndex)
      parts.push({ type: "text", text })
    })
    views.push({
      info: { id: idOf(message, index), sessionID, role: roleOf(message, "user") },
      parts,
    })
    bindings.push({ textIndices })
  })
  return { views, bindings }
}

function sameText(next: readonly unknown[], previous: readonly unknown[]): boolean {
  if (next.length !== previous.length) return false
  for (let index = 0; index < next.length; index += 1) {
    const a = next[index] as { type?: unknown; text?: unknown }
    const b = previous[index] as { type?: unknown; text?: unknown }
    if (a?.type !== b?.type || a?.text !== b?.text) return false
  }
  return true
}

/**
 * Rebuild one message's `content` from the transform's view: text parts keep
 * their original position and properties (only `text` moves), removed text
 * parts are dropped, appended text parts land at the end, and every non-text
 * part survives untouched. Assigns a fresh array only when something changed.
 */
function applyOne(messages: unknown[], index: number, view: V1MessageView, binding: MessageViewBinding): boolean {
  const raw = (messages[index] ?? {}) as V2MessageLike
  const content = Array.isArray(raw.content) ? (raw.content as unknown[]) : []
  const next: unknown[] = []
  let structuralChange = false
  content.forEach((part, partIndex) => {
    const slot = binding.textIndices.indexOf(partIndex)
    if (slot === -1) {
      next.push(part)
      return
    }
    const edited = view.parts[slot]
    if (edited === undefined) {
      structuralChange = true
      return
    }
    if (edited.text === textOf(part)) {
      next.push(part)
      return
    }
    next.push({ ...(part as Record<string, unknown>), text: edited.text })
  })
  // A transform that appends text already present in the message is a no-op:
  // the ECC intent router appends its directive on every model call, so a
  // transcript that already carries one must not grow a second copy.
  const present = new Set<string>()
  content.forEach((part) => {
    const text = textOf(part)
    if (text !== null) present.add(text)
  })
  for (let slot = binding.textIndices.length; slot < view.parts.length; slot += 1) {
    const appended = view.parts[slot]
    if (appended === undefined) continue
    if (present.has(appended.text)) continue
    present.add(appended.text)
    next.push({ type: "text", text: appended.text })
    structuralChange = true
  }
  if (!structuralChange && sameText(next, content)) return false
  try {
    ;(raw as { content?: unknown }).content = next
  } catch {
    // A frozen message is the host's to mutate; the edit simply does not land.
    return false
  }
  return true
}

export function applyMessageViews(
  messages: unknown[],
  views: readonly V1MessageView[],
  bindings: readonly MessageViewBinding[],
): ApplyOutcome {
  let edited = 0
  const originalCount = bindings.length
  for (let index = 0; index < originalCount; index += 1) {
    const view = views[index]
    const binding = bindings[index]
    if (view === undefined || binding === undefined) continue
    if (applyOne(messages, index, view, binding)) edited += 1
  }
  let added = 0
  for (let index = originalCount; index < views.length; index += 1) {
    const view = views[index]
    if (view === undefined) continue
    const text = view.parts.map((part) => part.text).filter((value) => value.length > 0).join("\n\n")
    if (text.length === 0) continue
    messages.push({
      id: view.info.id,
      role: roleOf(view.info as V2MessageLike, "assistant"),
      content: [{ type: "text", text }],
    })
    added += 1
  }
  return { edited, added }
}
