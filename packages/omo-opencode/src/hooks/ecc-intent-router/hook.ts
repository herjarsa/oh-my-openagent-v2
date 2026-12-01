import type { Message, Part } from "@opencode-ai/sdk"
import { getSessionAgent, subagentSessions } from "../../features/claude-code-session-state"
import { generatePartId } from "../../features/hook-message-injector/id-generation"
import {
  isRealUserMessage,
  isRealUserTextPart,
  isSyntheticOrInternalOnlyTextParts,
  log,
} from "../../shared"
import { isSystemDirective } from "../../shared/system-directive"
import { isNonOmoAgent } from "../keyword-detector/constants"
import { extractPromptText, looksLikeSlashCommand } from "../keyword-detector/detector"
import { ECC_ROUTE_MARKER, formatEccRouteDirective } from "./directive"
import { routeEccIntent } from "./router"

type MessageWithParts = { info: Message; parts: Part[] }

const ECC_ROUTE_PART_ID_PREFIX = "prt_ecc_route_"

/**
 * The route part is identified by what it says, not by a hand-rolled id: the
 * marker is the durable signal, and the id comes from the shared generator so
 * every synthetic part in the transcript shares one id shape. The legacy
 * prefix stays recognised so a marker injected before this change is still
 * cleaned up instead of accumulating.
 */
function isEccRoutePart(part: Part): boolean {
  if (typeof part.id === "string" && part.id.startsWith(ECC_ROUTE_PART_ID_PREFIX)) return true
  if (part.type !== "text") return false
  return part.synthetic === true && part.text.includes(ECC_ROUTE_MARKER)
}

function stripStaleRouteParts(messages: MessageWithParts[]): void {
  for (const message of messages) {
    const kept = message.parts.filter((part) => !isEccRoutePart(part))
    if (kept.length === message.parts.length) continue
    message.parts.splice(0, message.parts.length, ...kept)
  }
}

function findLastUserMessage(messages: MessageWithParts[]): MessageWithParts | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.info.role === "user") {
      return message
    }
  }

  return undefined
}

function readInfoAgent(info: Message): string | undefined {
  if (!("agent" in info)) return undefined
  return typeof info.agent === "string" ? info.agent : undefined
}

export function createEccIntentRouterHook(args: { allowedSkills: ReadonlySet<string> }): {
  "experimental.chat.messages.transform": (
    input: Record<string, never>,
    output: { messages: MessageWithParts[] },
  ) => Promise<void>
} {
  const { allowedSkills } = args

  return {
    "experimental.chat.messages.transform": async (_input, output): Promise<void> => {
      // The directive is a per-turn mandate, so a marker left on an earlier turn by a
      // previous pass must not survive into this request.
      stripStaleRouteParts(output.messages)

      const lastUserMessage = findLastUserMessage(output.messages)
      if (!lastUserMessage) return
      if (!isRealUserMessage(lastUserMessage)) return

      const sessionID = lastUserMessage.info.sessionID
      if (typeof sessionID !== "string" || sessionID.length === 0) return
      if (subagentSessions.has(sessionID)) return

      const agent = getSessionAgent(sessionID) ?? readInfoAgent(lastUserMessage.info)
      if (isNonOmoAgent(agent)) return

      if (isSyntheticOrInternalOnlyTextParts(lastUserMessage.parts)) return

      const realUserText = extractPromptText(lastUserMessage.parts.filter(isRealUserTextPart))
      if (isSystemDirective(realUserText)) return
      if (looksLikeSlashCommand(realUserText)) return

      const route = routeEccIntent(realUserText, allowedSkills)
      if (!route) return

      const messageID = lastUserMessage.info.id
      if (typeof messageID !== "string" || messageID.length === 0) return

      const directiveText = formatEccRouteDirective(route)
      const existing = lastUserMessage.parts.find(isEccRoutePart)
      if (existing && existing.type === "text") {
        existing.text = directiveText
      } else {
        lastUserMessage.parts.push({
          id: generatePartId(),
          sessionID,
          messageID,
          type: "text",
          text: directiveText,
          synthetic: true,
        } as Part)
      }

      log("[ecc-intent-router] Routed intent", { intent: route.intent, skill: route.skill })
    },
  }
}
