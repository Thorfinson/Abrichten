/*
 * What the assistant can call (spec 11, part 2). A tool is the app's own door, as a script has it: it reads through
 * the reading interface, or it makes a proposal; it never changes the model. The conversation loop hands a provider
 * the tools' names, descriptions and schemas, and runs the tool a provider's answer names.
 */

/** What a tool hands back to the model. `text` is in the app's own words and marks: unknown stays unknown. */
export interface AssistantToolResult {
  ok: boolean
  text: string
  /** Pictures for the model (part 4): PNG as base64, without a data: prefix. `caption` is for the person: every
   *  picture that leaves is shown in the conversation with the line that says what it is (it is not sent) */
  images?: { mediaType: 'image/png'; dataBase64: string; caption?: string }[]
  /** A proposal this call made (part 3): shown to the person, applied only when they accept it */
  proposalId?: string
}

export interface AssistantTool {
  /** snake_case, unique among the tools */
  name: string
  /** For the model, in English */
  description: string
  /** JSON Schema of the input: type 'object', additionalProperties false */
  inputSchema: Record<string, unknown>
  /** read: answers a question about the project. propose: makes a proposal the person accepts or discards */
  kind: 'read' | 'propose'
  /** What the tool needs of the model: a model that cannot do it does not get the tool (./tools.ts toolsFor) */
  needs?: 'images'
  run(input: unknown): Promise<AssistantToolResult>
}
