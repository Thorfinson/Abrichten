/** Track + knob of an on/off switch. Purely visual: put it inside the element carrying role="switch". */
export function SwitchTrack({ on, tone = 'accent' }: { on: boolean; tone?: 'accent' | 'action' }) {
  // a switch is no state: on is the action blue (or the craft accent), never a state colour (utils/stateColors)
  const onColour = tone === 'action' ? 'bg-action' : 'bg-accent'
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 w-6 h-3.5 rounded-full transition-colors ${on ? onColour : 'bg-chrome-hover'}`}
    >
      <span
        className={`absolute top-0.5 left-0 w-2.5 h-2.5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-3' : 'translate-x-0.5'}`}
      />
    </span>
  )
}
