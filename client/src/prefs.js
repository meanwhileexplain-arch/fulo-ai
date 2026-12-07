// Apply the user's appearance + accent-colour preferences to the page
// (Settings → General). Appearance: system (default, follows the OS),
// light, dark. Accent: blue (default), green, purple, orange, pink, teal.
export function applyUserPrefs(user) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const appearance = user?.appearance || 'system'
  if (appearance === 'light' || appearance === 'dark') root.setAttribute('data-theme', appearance)
  else root.removeAttribute('data-theme')
  const accent = user?.accentColor || 'blue'
  if (accent && accent !== 'blue') root.setAttribute('data-accent', accent)
  else root.removeAttribute('data-accent')
}
