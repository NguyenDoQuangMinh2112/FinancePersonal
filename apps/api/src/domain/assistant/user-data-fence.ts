/**
 * Fencing for user-controlled data placed inside prompts (category names, shopping item
 * names, event titles/notes, etc.). A literal `<user_data>`, `</user_data>`,
 * `<user_memory>` or `</user_memory>` in that text must never open or close the block.
 * Pure: no Nest/Prisma imports.
 */

/** Neutralize any user-data/user-memory delimiter by replacing its opening `<` with `‹`. */
export function defangUserData(text: string): string {
  return text.replace(/<(?=\s*\/?\s*user_(?:data|memory))/gi, '‹');
}

/** Wraps a body in `<user_data>...</user_data>` with every nested delimiter defanged. */
export function wrapUserData(body: string): string {
  return `<user_data>\n${defangUserData(body)}\n</user_data>`;
}
