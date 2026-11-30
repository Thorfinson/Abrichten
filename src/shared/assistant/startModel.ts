/*
 * A model found in a provider's list by the words of its name (spec 11, "Settled by the owner": the model each
 * provider starts with is named, and its exact id is the provider's list's; decision 0368). The app writes no id of
 * such a model down: "Sol 6.2" is looked for in the list as the words "sol" and "6.2".
 *
 * Case and separators are ignored. A name and an id are read as their words: runs of letters and runs of digits, so
 * "Muster-6.2 Sol", "muster_6_2_sol" and "sol6.2" all hold "sol" and "6.2". A word of the wanted name that is several words
 * itself ("6.2") must stand together, in its order: "5.6-sol-2026" does not hold "6.2".
 */

/** A name or an id as its words: lower case, cut wherever a letter meets a digit and at everything that is neither */
export const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-z]+|\d+/g) ?? []

/** `part` stands in `all` as neighbours, in its order */
function holds(all: readonly string[], part: readonly string[]): boolean {
  for (let at = 0; at + part.length <= all.length; at++) {
    if (part.every((word, i) => all[at + i] === word)) return true
  }
  return false
}

/** How many words `text` has beside the name's; null: it does not hold every word of the name */
function beside(text: string, name: readonly (readonly string[])[]): number | null {
  const all = wordsOf(text)
  if (!name.length || !name.every((part) => part.length > 0 && holds(all, part))) return null
  return all.length - name.reduce((n, part) => n + part.length, 0)
}

/**
 * The listed model whose id or name holds every word of `name`; undefined: the list names none. Of several, the
 * plainest: the one with the fewest other words (a dated or a special variant has more), then the shortest id, then
 * the first listed.
 */
export function modelNamed<M extends { id: string; name: string }>(name: readonly string[], models: readonly M[]): M | undefined {
  const wanted = name.map(wordsOf)
  let best: { model: M; others: number } | undefined
  for (const model of models) {
    const found = [beside(model.id, wanted), beside(model.name, wanted)].filter((n): n is number => n !== null)
    if (!found.length) continue
    const others = Math.min(...found)
    if (!best || others < best.others || (others === best.others && model.id.length < best.model.id.length)) best = { model, others }
  }
  return best?.model
}
