import type { Message, Part } from "@opencode-ai/sdk"
import { getSessionAgent, subagentSessions } from "../../features/claude-code-session-state"
import {
  isRealUserMessage,
  isRealUserTextPart,
  isSyntheticOrInternalOnlyTextParts,
  log,
} from "../../shared"
import { isSystemDirective } from "../../shared/system-directive"
import { isNonOmoAgent } from "../keyword-detector/constants"
import { extractPromptText, looksLikeSlashCommand } from "../keyword-detector/detector"
import { formatEccRouteDirective } from "./directive"
import { routeEccIntent } from "./router"

type MessageWithParts = { info: Message; parts: Part[] }

const ECC_ROUTE_PART_ID_PREFIX = "prt_ecc_route_"

function isEccRoutePart(part: Part): boolean {
  return typeof part.id === "string" && part.id.startsWith(ECC_ROUTE_PART_ID_PREFIX)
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

      const partID = `${ECC_ROUTE_PART_ID_PREFIX}${messageID}`
      const directiveText = formatEccRouteDirective(route)
      const existing = lastUserMessage.parts.find((part) => part.id === partID)
      if (existing && existing.type === "text") {
        existing.text = directiveText
      } else if (!existing) {
        lastUserMessage.parts.push({
          id: partID,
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
