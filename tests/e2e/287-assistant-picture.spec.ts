import { test, expect, type Page } from '@playwright/test'
import { boot, start, tool } from './door-fixture'
import { openChat, say, standIn, standInLog } from './assistant-fixture'
import { chooseRealistic, openIn3d } from './realistic-helpers'
import { kitchenProject } from './realistic-fixture'

/**
 * See: pictures of the model (spec 11 part 4, acceptance criterion 9; decision 0360). One function gives a picture of
 * the model as it is, from a named view or framed on parts, with the states the working view shows; the assistant asks
 * for one with its tool view_picture, the person sends what they are looking at with one control, and every picture
 * that leaves is shown in the conversation. A model that cannot read images gets no such tool, said in words. On
 * request and where the realistic look is shown, the realistic still is handed over instead.
 * The provider is the stand-in: nothing leaves the machine. Invented data: the shelf unit "Musterregal" of the door
 * fixture — 1.2 m wide with its brace, 720 mm high, 300 mm deep.
 */

/** The box around the parts' own colour in a picture (a data: address), in px, and the picture's size */
async function partsIn(page: Page, src: string): Promise<{ width: number; height: number; x0: number; x1: number; y0: number; y1: number; count: number }> {
  return page.evaluate(async (address) => {
    const image = new Image()
    image.src = address
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const box = { width: canvas.width, height: canvas.height, x0: canvas.width, x1: -1, y0: canvas.height, y1: -1, count: 0 }
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      // the fixture's parts are tan (#d2b48c), lit or in shade; the grid is grey, the axes pure, the background dark
      if (r > 100 && r > g && g > b && r - b > 30 && r - b < 130 && g > 70) {
        box.count++
        if (x < box.x0) box.x0 = x
        if (x > box.x1) box.x1 = x
        if (y < box.y0) box.y0 = y
        if (y > box.y1) box.y1 = y
      }
    }
    return box
  }, src)
}
const shape = (b: { x0: number; x1: number; y0: number; y1: number }): number => (b.x1 - b.x0) / (b.y1 - b.y0)

/** The shelf unit, shown in the 3D view */
async function startIn3d(page: Page): Promise<void> {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setActiveView('3d'))
  await page.waitForFunction(() => !!window.__r3f && (window.__r3f.camera as any).isPerspectiveCamera)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-chat-history')
    localStorage.removeItem('abrichten-settings')
  })
})

test('a picture asked for shows the named view of the model and appears in the conversation', async ({ page }) => {
  await startIn3d(page)
  await standIn(page, [
    { text: 'Ich sehe mir das Regal von vorn und von oben an.', toolCalls: [{ name: 'view_picture', input: { view: 'front' } }, { name: 'view_picture', input: { view: 'top' } }] },
    { toolCalls: [{ name: 'view_picture', input: { view: 'side', part_ids: ['links', 'gibt-es-nicht'] } }] },
    { text: 'Die Leiste steht in der linken Seite.' }
  ])
  const chat = await openChat(page)
  await say(page, 'Sieh dir das Regal an.')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Die Leiste steht in der linken Seite.')

  // in the conversation: every picture the assistant was given, each with the line that says what it is
  const shown = chat.getByTestId('chat-picture')
  await expect(shown).toHaveCount(3)
  await expect(shown.nth(0).getByTestId('chat-picture-caption')).toHaveText('Frontsicht, das ganze Modell · Arbeitsansicht, ohne die Beschriftungen des Fensters · ein Blick, keine Prüfung')
  await expect(shown.nth(1).getByTestId('chat-picture-caption')).toHaveText(/^Draufsicht, das ganze Modell · /)
  await expect(shown.nth(2).getByTestId('chat-picture-caption')).toHaveText(/^Aufriss, auf 1 Teil gerichtet: Regal 1 Seite links · /)
  const sources = await shown.locator('img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src))
  expect(sources).toHaveLength(3)
  for (const src of sources) expect(src).toMatch(/^data:image\/png;base64,/)

  // what the provider was sent: the same pictures, as the answers of the tool, with what each shows in words
  const asked = await standInLog(page)
  expect(asked).toHaveLength(3)
  const answers = (asked[2].messages as any[]).filter((m) => m.role === 'tool').flatMap((m) => m.answers)
  expect(answers.map((a: any) => [a.name, a.ok, a.images?.length])).toEqual([['view_picture', true, 1], ['view_picture', true, 1], ['view_picture', true, 1]])
  expect(answers.map((a: any) => `data:${a.images[0].mediaType};base64,${a.images[0].dataBase64}`)).toEqual(sources)
  // the line under a picture is for the person: the model gets the picture and the tool's words
  expect(Object.keys(answers[0].images[0]).sort()).toEqual(['dataBase64', 'mediaType'])
  expect(answers[0].text).toMatch(/^picture: \d+ × \d+ px, shown to the person in the conversation as "Frontsicht, das ganze Modell · /)
  expect(answers[0].text).toContain('- the front view (a drawing without perspective), framing the whole model')
  expect(answers[0].text).toContain('- the statics\' colours are off: parts have their own colours')
  expect(answers[0].text).toContain('- left out: the labels and numbers the window writes over the model')
  expect(answers[0].text).toContain('A picture is a look, never a check')
  expect(answers[2].text).toContain('- the side view (a drawing without perspective), framed on 1 part: Regal 1 Seite links')
  expect(answers[2].text).toContain('- not drawn in the views, so not framed: gibt-es-nicht')

  // each picture shows its view of this model: 1.2 m × 720 mm from the front, 1.2 m × 300 mm from above, and the
  // one side, 300 mm × 720 mm, from the side
  const [front, top, side] = await Promise.all(sources.map((src) => partsIn(page, src)))
  for (const p of [front, top, side]) expect(p.count, 'the parts are in the picture').toBeGreaterThan(2000)
  expect(shape(front)).toBeGreaterThan(1.3)
  expect(shape(front)).toBeLessThan(2.1)
  expect(shape(top)).toBeGreaterThan(3)
  expect(shape(side)).toBeLessThan(0.6)
  // framed: the model fills the picture and lies within it
  expect(front.x1 - front.x0).toBeGreaterThan(front.width * 0.6)
  expect(front.x0).toBeGreaterThan(0)
  expect(front.x1).toBeLessThan(front.width - 1)
  expect(side.y1 - side.y0).toBeGreaterThan(side.height * 0.6)
  expect(Math.max(front.width, front.height)).toBeLessThanOrEqual(1280)

  // the window's own view is as it was: the 3D view, its camera where it stood
  expect(await page.evaluate(() => window.__uiStore.getState().activeView)).toBe('3d')
})

test('a picture shows the states the working view shows, and is refused in words where there is nothing to show', async ({ page }) => {
  await startIn3d(page)
  const plain = await tool(page, 'view_picture', { view: '3d' }) as any
  expect(plain.ok, plain.text).toBe(true)
  expect(plain.images).toHaveLength(1)
  expect(plain.images[0].caption).toBe('3D-Ansicht, das ganze Modell · Arbeitsansicht, ohne die Beschriftungen des Fensters · ein Blick, keine Prüfung')
  // the statics' colours on, a part selected, one hidden, a proposal's preview drawn: said, and drawn
  await page.evaluate(() => {
    const ui = window.__uiStore.getState()
    ui.toggleStaticOverlay()
    ui.selectBoard('r', 'rechts')
    ui.setPartsHidden(['strebe'], true)
  })
  const proposed = await tool(page, 'propose_changes', { title: 'Seite 10 mm weiter', actions: [{ action: 'updateBoard', args: ['r', 'rechts', { position: { x: 592, y: 0, z: 0 } }] }] })
  expect(proposed.ok, proposed.text).toBe(true)
  const states = await tool(page, 'view_picture', {}) as any
  expect(states.ok, states.text).toBe(true)
  expect(states.text).toContain('- the 3D view, with the camera the window has now: what the person is looking at')
  expect(states.text).toContain('- the statics\' colours are on (payload 20 kg per shelf): a part\'s colour is its rating, grey is not checked')
  expect(states.text).toContain('- 1 selected part glows, with the handles to move them')
  expect(states.text).toContain('- 1 part is hidden in the view and not drawn')
  expect(states.text).toContain(`- the preview of proposal ${proposed.proposalId} is drawn in the assistant's hue`)
  expect(states.images[0].caption).toBe('3D-Ansicht, wie im Fenster gezeigt · Statikfarben an · 1 Teil ausgeblendet · mit der Vorschau des Vorschlags · Arbeitsansicht, ohne die Beschriftungen des Fensters · ein Blick, keine Prüfung')
  expect(states.images[0].dataBase64).not.toBe(plain.images[0].dataBase64)
  // parts that are not drawn cannot be framed, and a view there is none of is said
  const none = await tool(page, 'view_picture', { view: 'front', part_ids: ['extra'] })
  expect(none.ok).toBe(false)
  expect(none.text).toMatch(/^None of the parts named is drawn in the views \(extra\): not in the project, or in an unticked assembly\.$/)
  const no = await page.evaluate(() => (window as any).__assistant.runTool('view_picture', { view: 'hinten' }))
  expect(no.ok).toBe(false)
  expect(no.text).toContain('There is no view "hinten". The views are: front, side, top, 3d, current.')
  // the realistic still only where that look is shown
  const still = await tool(page, 'view_picture', { look: 'realistic' })
  expect(still.ok).toBe(false)
  expect(still.text).toMatch(/^The realistic look is not shown in the window/)
})

test('the person sends what they are looking at with one control; every picture that leaves is shown', async ({ page }) => {
  await startIn3d(page)
  await standIn(page, [{ text: 'Ich sehe das Regal.', toolCalls: [{ name: 'view_picture', input: { view: 'front' } }] }, { text: 'Von vorn auch.' }])
  const chat = await openChat(page)
  const send = chat.getByTestId('chat-send-view')
  await expect(send).toBeEnabled()
  await expect(send).toHaveAttribute('title', /Ansicht mitschicken: ein Bild dessen, was du gerade siehst/)
  await send.click()
  // shown before it leaves, with what it is
  await expect(chat.getByTestId('chat-attached-picture')).toBeVisible()
  await expect(chat.getByTestId('chat-attached-caption')).toHaveText(/^3D-Ansicht, wie im Fenster gezeigt · /)
  expect(await standInLog(page)).toHaveLength(0)
  await chat.getByRole('textbox').press('Enter')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Von vorn auch.')
  const question = chat.getByTestId('chat-question')
  await expect(question).toContainText('Das ist die Ansicht, die ich gerade sehe.')
  await expect(question.getByTestId('chat-picture-caption')).toHaveText(/^3D-Ansicht, wie im Fenster gezeigt · /)
  // every picture the provider was sent stands in the conversation: the person's, and the one the tool was handed
  const asked = await standInLog(page)
  const sent: string[] = []
  for (const m of asked[1].messages as any[]) {
    for (const part of m.parts ?? []) if (part.type === 'image') sent.push(`data:${part.mediaType};base64,${part.dataBase64}`)
    for (const a of m.answers ?? []) for (const image of a.images ?? []) sent.push(`data:${image.mediaType};base64,${image.dataBase64}`)
  }
  expect(sent).toHaveLength(2)
  const shown = await chat.locator('img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src))
  expect(shown.sort()).toEqual([...sent].sort())
  expect(await partsIn(page, sent[0]).then((p) => p.count)).toBeGreaterThan(2000)

  // kept between starts: the line of each picture, not its bytes
  const kept = await page.evaluate(() => localStorage.getItem('abrichten-chat-history') ?? '')
  expect(kept).not.toContain('base64')
  expect(kept).toContain('Frontsicht, das ganze Modell')
  expect(kept).toContain('3D-Ansicht, wie im Fenster gezeigt')
})

test('a model that cannot read images gets no tool for a picture, and that is said in words', async ({ page }) => {
  await startIn3d(page)
  await standIn(page, [{ text: 'Ich versuche es trotzdem.', toolCalls: [{ name: 'view_picture', input: { view: 'front' } }] }, { text: 'Ich kann das Modell nicht sehen.' }], { model: 'stand-in/no-pictures' })
  const chat = await openChat(page)
  // the control is there and says why it cannot be used
  const send = chat.getByTestId('chat-send-view')
  await expect(send).toBeDisabled()
  await expect(send).toHaveAttribute('title', /Dieses Modell kann keine Bilder lesen\. Eine Skizze oder ein Bild lässt sich ihm nicht schicken\./)
  await say(page, 'Sieh dir das Regal an.')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Ich kann das Modell nicht sehen.')
  const asked = await standInLog(page)
  expect(asked[0].tools.map((t) => t.name)).not.toContain('view_picture')
  expect(asked[0].tools.map((t) => t.name)).toEqual(expect.arrayContaining(['project_outline', 'explain_finding', 'propose_changes']))
  expect(asked[0].system.stable).toContain('- Pictures: this model cannot read images, so there is no tool for a picture of the model and none is sent.')
  expect(asked[0].system.stable).not.toContain('view_picture')
  // a call all the same is answered as what it is: no such tool; no picture was made and none is shown
  const answer = (asked[1].messages as any[]).find((m) => m.role === 'tool').answers[0]
  expect(answer.ok).toBe(false)
  expect(answer.text).toMatch(/^There is no tool "view_picture"\./)
  expect(answer.images).toBeUndefined()
  await expect(chat.getByTestId('chat-picture')).toHaveCount(0)
  expect(await chat.locator('img').count()).toBe(0)
})

test('where the realistic look is shown, the realistic still is handed over on request, and the working picture is refused in words', async ({ page }) => {
  test.setTimeout(180_000)
  await boot(page)
  await openIn3d(page, kitchenProject({ name: 'Musterküche' }))
  await chooseRealistic(page)
  // the working view is not drawn now: no picture with the states of the checks, and that is said
  const working = await tool(page, 'view_picture', { view: 'front' })
  expect(working.ok).toBe(false)
  expect(working.text).toMatch(/^The 3D view shows the realistic look, so the working view with the states of the checks is not drawn now\./)
  // on request: the realistic still, with the line that it is a view only
  const still = await tool(page, 'view_picture', { look: 'realistic' }) as any
  expect(still.ok, still.text).toBe(true)
  expect(still.images).toHaveLength(1)
  expect(still.images[0].caption).toBe('3D-Ansicht, realistische Darstellung, wie im Fenster gezeigt · nur eine Ansicht: sie zeigt keinen Zustand einer Prüfung')
  expect(still.text).toContain('- a view only: it shows no state of any check, no selection and no proposal')
  const size = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  }, still.images[0].dataBase64)
  expect(size).toEqual([1280, 720])
  // the person's control sends what they are looking at: the realistic still, said as such
  await standIn(page, [{ text: 'Ein schönes Bild.' }])
  const chat = await openChat(page)
  await chat.getByTestId('chat-send-view').click()
  await expect(chat.getByTestId('chat-attached-caption')).toHaveText(/realistische Darstellung, wie im Fenster gezeigt · nur eine Ansicht/)
})
