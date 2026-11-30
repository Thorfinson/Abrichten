import type { Project } from '../types/furniture'
import { boardOfModel } from '../services/sketch-parser'
import { ActionRefusal, type ActionCall } from '../store/projectActions'

/*
 * The new parts of a proposal, held to what a part may be before the store is asked (spec 11 part 2, decision 0359).
 * A new piece from a description or a sketch comes as a proposal like any other change: the actions that add parts
 * (addBoard, addBoardsBatch, addAssemblyWithBoards) with the boards a model made up. The store takes a board as it is
 * given, so each one is read first (services/sketch-parser.ts boardOfModel): a size that is no number or outside what
 * a part may have, a place that is missing, a material the app does not know — each refuses the proposal, with every
 * reason at once, so the assistant asks the person or corrects it. Nothing is guessed and nothing is cut to fit.
 * A board given whole and right comes out as it went in, so the proposal writes what a script writes for the same
 * actions.
 */

/** Where the boards of an action are: the index of the argument, and whether it is a list */
// design-lock-ok: the actions are named, not called; a proposal is made and accepted in ./propose, which reads the lock
const BOARDS: Readonly<Record<string, { arg: number; list: boolean }>> = {
  addBoard: { arg: 1, list: false },
  addBoardsBatch: { arg: 1, list: true },
  addAssemblyWithBoards: { arg: 1, list: true }
}

/**
 * The actions with every new board read as a model's board; refused (ActionRefusal, with one line per board that
 * cannot be taken) when one is not a board the app can hold. Actions that add no part are handed on as they are.
 */
export function withModelBoards(actions: readonly ActionCall[], project: Pick<Project, 'customMaterials'>): ActionCall[] {
  const own = project.customMaterials ?? []
  const problems: string[] = []
  const read = (board: unknown, path: string): unknown => {
    try {
      return boardOfModel(board, path, own)
    } catch (err) {
      problems.push(err instanceof Error ? err.message : String(err))
      return board
    }
  }
  const out = actions.map((a, i) => {
    const where = BOARDS[a.action]
    const given = where ? a.args?.[where.arg] : undefined
    if (!where || given === undefined) return a
    const path = `action ${i + 1} (${a.action})`
    // an argument of another kind is the door's to refuse, in its own words (store/projectActions.ts)
    if (where.list ? !Array.isArray(given) : typeof given !== 'object' || given === null) return a
    const boards = where.list ? (given as unknown[]).map((b, n) => read(b, `${path}, boards[${n}]`)) : read(given, `${path}, board`)
    const args = [...(a.args ?? [])]
    args[where.arg] = boards
    return { ...a, args }
  })
  if (problems.length) {
    throw new ActionRefusal('invalid-board', `${problems.length === 1 ? 'A new part cannot' : `${problems.length} new parts cannot`} be proposed as given; nothing was proposed. Correct ${problems.length === 1 ? 'it' : 'them'}, or ask the person for what is missing:`, problems)
  }
  return out
}
