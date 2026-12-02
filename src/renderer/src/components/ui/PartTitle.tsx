import { usePartRefs } from '../../hooks/usePartTitle'
import { plainShown } from '../../utils/textMarks'
import { PartName } from './PartName'
import { ShownText } from './ShownText'

/**
 * A part of the project by its id, as the window names it (spec 13, decision 0424): its label in the window's language
 * ("Shelf 2"; the number is the same in both) and its name there with the name's marks — the other language's name
 * muted with its tag where it has none, "older than EN", "†" (components/ui/ShownText). `plain`: the name as plain
 * text with its tag and "†" (utils/textMarks plainShown), for a narrow place such as a label drawn over the model.
 * A part that is gone: `fallback`, else its id.
 */
export function PartTitle({ id, plain = false, labelClassName, fallback }: { id: string; plain?: boolean; labelClassName?: string; fallback?: string }) {
  const info = usePartRefs().get(id)
  if (!info) return <>{fallback ?? id}</>
  return <PartName label={info.label} labelClassName={labelClassName} name={plain ? plainShown(info.shown) : <ShownText shown={info.shown} testId="part-title-name" />} />
}
