// Client parity tests for the ChatGPT-parity build (Dec 2026).
// Pure-function tests for the image-detection routing, plus static
// checks over the client source: every promised feature must be present
// in the code, and every forbidden surface (plans / upgrade / usage
// limits) must be absent from the rendered UI.
// Run: node --test client/tests/parity.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { looksLikeImageRequest, looksLikeImageEdit } from '../src/lib/imageDetect.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(root, '..')
const src = (p) => readFileSync(path.join(root, p), 'utf8')
const serverSrc = (p) => readFileSync(path.join(repoRoot, p), 'utf8')

test('image requests are detected', () => {
  const yes = [
    'Generate an image of a golden retriever puppy in a park at sunset',
    'create an image of a red car',
    'draw me a cat',
    'make a poster for my birthday',
    'image of a mountain lake',
    'picture of a dog',
    'Design a logo for a coffee shop',
    'paint a sunset over the sea',
    'show me an image of a robot',
  ]
  for (const t of yes) assert.equal(looksLikeImageRequest(t), true, t)
  const no = [
    'What is the capital of France?',
    'Write a poem about the sea',
    'Explain how airplanes fly',
    'make a plan for tomorrow',
    'Tell me a joke',
  ]
  for (const t of no) assert.equal(looksLikeImageRequest(t), false, t)
})

test('image edit follow-ups are detected only after an image', () => {
  assert.equal(looksLikeImageEdit('make the sky more orange', true), true)
  assert.equal(looksLikeImageEdit('change the background to a beach', true), true)
  assert.equal(looksLikeImageEdit('remove the cat', true), true)
  assert.equal(looksLikeImageEdit('make the sky more orange', false), false)
  // A fresh image request is not an edit.
  assert.equal(looksLikeImageEdit('generate an image of a dog', true), false)
  // "make a plan" after an image is a text question, not an image edit.
  assert.equal(looksLikeImageEdit('make a plan for tomorrow', true), false)
  assert.equal(looksLikeImageEdit('what is the capital of France?', true), false)
})

test('+ menu has the ChatGPT items and @ menu has the shortcuts', () => {
  const composer = src('src/components/Composer.jsx')
  for (const label of ['Add photos', 'Web search', 'Create image', 'Deep research', 'Add files']) {
    assert.ok(composer.includes(label), `+ menu missing: ${label}`)
  }
  for (const id of ["id: 'image'", "id: 'research'", "id: 'websearch'", "id: 'project'", "id: 'photos'"]) {
    assert.ok(composer.includes(id), `@ menu missing: ${id}`)
  }
  assert.ok(composer.includes('Describe an image'), 'image-mode placeholder missing')
  assert.ok(composer.includes('aspect-chip'), 'aspect-ratio chips missing')
})

test('Images page has Trending + Templates tabs and all 12 trending templates', () => {
  const page = src('src/pages/ImagesPage.jsx')
  assert.ok(page.includes('Trending'), 'Trending tab missing')
  assert.ok(page.includes('Templates'), 'Templates tab missing')
  const labels = ['Anime reaction GIF', "'80s flashback", 'Childhood Portrait', 'Movie Poster', 'Rickshaw Selfie', 'Comic Hero', 'Poster', 'Interior design', 'Logo', 'Illustration', 'Headshot', 'Icon']
  for (const l of labels) assert.ok(page.includes(l), `trending template missing: ${l}`)
  assert.ok(page.includes('TRENDING_TEMPLATES'), 'trending list missing')
  // All 25 style tiles still present (8 main + 17 more).
  const styles = src('src/pages/ImagesPage.jsx')
  assert.ok(styles.includes('MORE_STYLES'), 'more-styles list missing')
  assert.ok(page.includes('Your reference photos'), 'reference-photos wiring missing')
})

test('Settings has the ChatGPT sections and no forbidden screens', () => {
  const s = src('src/pages/SettingsPage.jsx')
  for (const label of ['Appearance', 'Accent color', 'Nickname', 'App language', 'Reference photos', 'Visual answers', 'Homepage suggestions', 'Voice', 'Notifications', 'History & data', 'Export Data', 'Delete Account']) {
    assert.ok(s.includes(label), `settings missing: ${label}`)
  }
  assert.ok(s.includes('Coming soon'), 'notifications must be honestly labelled Coming soon')
  assert.ok(!s.includes('Usage and limits'), 'usage-limits screen must not exist')
  assert.ok(!s.includes('Upgrade to'), 'no upgrade row allowed')
  assert.ok(!s.includes('Plus'), 'no Plus upsell allowed')
})

test('Customize has personality, memory, plugins link and honest Coming soon rows', () => {
  const c = src('src/pages/CustomizePage.jsx')
  for (const label of ['Default', 'Friendly', 'Professional', 'Concise', 'Playful', 'Memory', 'Plugins', 'Email', 'Calendar', 'Contacts', 'Location']) {
    assert.ok(c.includes(label), `customize missing: ${label}`)
  }
  assert.ok(c.includes('Coming soon'), 'Email/Calendar/Contacts must be Coming soon')
  assert.ok(c.includes('remember that'), 'remember-capture hint missing')
})

test('Sidebar has Pinned section and pin buttons; App wires pins', () => {
  const sidebar = src('src/components/Sidebar.jsx')
  assert.ok(sidebar.includes('Pinned'), 'Pinned section missing')
  assert.ok(sidebar.includes('pin-btn'), 'pin button missing')
  assert.ok(sidebar.includes('Customize'), 'Customize item missing')
  const app = src('src/App.jsx')
  assert.ok(app.includes('pinnedIds'), 'App must track pinned chats')
  assert.ok(app.includes('onTogglePin'), 'App must wire pin toggling')
  assert.ok(app.includes("view === 'customize'"), 'customize view missing')
})

test('Message list has image actions, vote wiring and source thumbnails', () => {
  const m = src('src/components/MessageList.jsx')
  for (const label of ['Download', 'Edit image', 'Try again', 'Making the first draft', 'src-thumbs', 'onVote', 'onImageEdit', 'onImageRetry']) {
    assert.ok(m.includes(label), `message list missing: ${label}`)
  }
})

test('Pollinations fallback note is shown (Images page + inline chat)', () => {
  const page = src('src/pages/ImagesPage.jsx')
  assert.ok(page.includes('result?.note'), 'Images page must show the fallback note')
  const app = src('src/App.jsx')
  assert.ok(app.includes('data?.note'), 'inline chat must include the fallback note in the reply')
  const route = serverSrc('server/src/routes/images.js')
  assert.ok(route.includes('generateImageWithFallback'), 'generate route must use the fallback')
  assert.ok(route.includes('POLLINATIONS_BUSY'), 'generate route must handle the busy free service')
  assert.ok(route.includes("provider: img.provider"), 'generate route must report the provider')
})

test('App keeps the locked decisions: free/unlimited, login wall, welcome text', () => {
  const app = src('src/App.jsx')
  assert.ok(app.includes('const PLANS_ENABLED = false'), 'plans must stay hidden')
  assert.ok(app.includes('sendImage'), 'inline image flow missing')
  assert.ok(app.includes('forceSearch'), 'web-search forcing missing')
  assert.ok(app.includes('locationEnabled'), 'location toggle wiring missing')
  assert.ok(app.includes('homepageSuggestions'), 'homepage-suggestions toggle wiring missing')
  const store = src('src/store.js')
  assert.ok(store.includes('Fulo.AI was made and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ — find him on Instagram @is4hiil'), 'welcome message text must stay exact')
  // The welcome MESSAGE itself (not the comments around it) must never
  // carry the plain name in brackets.
  const welcomeBlock = store.match(/WELCOME_MESSAGE = \{[\s\S]*?content: `([\s\S]*?)`/)
  assert.ok(welcomeBlock, 'welcome message block not found')
  assert.ok(!welcomeBlock[1].includes('(Sahil Khan)'), 'plain name must never appear in welcome text')
  // No forbidden surfaces anywhere in the client.
  const all = ['src/App.jsx', 'src/components/Sidebar.jsx', 'src/pages/SettingsPage.jsx', 'src/pages/CustomizePage.jsx', 'src/pages/ImagesPage.jsx', 'src/components/Composer.jsx', 'src/components/MessageList.jsx']
    .map((p) => src(p)).join('\n')
  assert.ok(!all.includes('Upgrade to ChatGPT Plus'), 'no Plus upsell anywhere')
  assert.ok(!all.includes('Usage and limits'), 'no usage-limits screen anywhere')
  assert.ok(!all.includes('Codex'), 'Codex is out of scope and must not appear')
  assert.ok(!all.includes('Wallet'), 'Wallet is out of scope and must not appear')
})

test('Login wall: logged out shows ONLY the login/signup screen', () => {
  const app = src('src/App.jsx')
  // The logged-out gate exists and comes BEFORE any sidebar/chat render.
  const gateIdx = app.indexOf('if (!user) return')
  assert.ok(gateIdx > -1, 'logged-out gate missing in App')
  const sidebarIdx = app.indexOf('<Sidebar')
  assert.ok(sidebarIdx > gateIdx, 'sidebar must render only after the logged-out gate')
  const heroIdx = app.indexOf('Where should we begin?')
  assert.ok(heroIdx > gateIdx, 'chat home must render only after the logged-out gate')
  assert.ok(app.includes('<AuthFlow onDone={handleAuthDone} onCancel={() => {}} hideBack />'), 'logged-out screen must be AuthFlow with no back button')
  // An expired/stale saved session is cleared on a 401 (other failures keep the user — cold server).
  assert.ok(app.includes('e.status === 401'), 'stale session must be cleared on 401')
  // The sidebar has no logged-out panel left at all.
  const sidebar = src('src/components/Sidebar.jsx')
  assert.ok(!sidebar.includes('Get responses tailored to you'), 'logged-out sidebar panel must be gone')
  assert.ok(!sidebar.includes('chat-fab'), 'logged-out Chat pill must be gone')
  // AuthFlow hides its Back buttons when it is the whole logged-out screen.
  const auth = src('src/components/AuthFlow.jsx')
  assert.ok(auth.includes('hideBack'), 'AuthFlow must support hideBack')
  assert.ok(auth.includes('!hideBack'), 'Back buttons must be conditional on hideBack')
  // The welcome auto-open-once behaviour is untouched by the gate.
  assert.ok(app.includes('hasSeenWelcome'), 'welcome-once tracking must stay')
  assert.ok(app.includes('markWelcomeSeen'), 'welcome-once marking must stay')
})
