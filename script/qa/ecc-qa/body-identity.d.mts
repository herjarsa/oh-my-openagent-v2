export declare function expectedServedBody(markdown: string): string

export declare function servedBodyIdentical(
  servedOutput: string,
  sourceMarkdown: string,
): { ok: boolean; reason: string }
