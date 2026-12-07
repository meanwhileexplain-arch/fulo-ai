// Shared helpers for routes.
function publicUser(user) {
  let referencePhotos = [];
  if (Array.isArray(user.reference_photos)) {
    referencePhotos = user.reference_photos;
  } else if (typeof user.reference_photos === 'string' && user.reference_photos) {
    try { const parsed = JSON.parse(user.reference_photos); if (Array.isArray(parsed)) referencePhotos = parsed; } catch {}
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    birthday: user.birthday || null,
    ageConfirmed: user.age_confirmed,
    interests: user.interests || [],
    onboardingDone: user.onboarding_done,
    createdAt: user.created_at,
    nickname: user.nickname || '',
    customInstructions: user.custom_instructions || '',
    memoryEnabled: user.memory_enabled !== false,
    personalized: user.personalized !== false,
    personality: user.personality || 'default',
    appLanguage: user.app_language || 'system',
    appearance: user.appearance || 'system',
    accentColor: user.accent_color || 'blue',
    visualAnswers: user.visual_answers !== false,
    homepageSuggestions: user.homepage_suggestions !== false,
    locationEnabled: user.location_enabled === true,
    referencePhotos,
  };
}

// The auto welcome message created in the user's first conversation on signup.
// Wording is fixed by the product spec — Fulo.AI was made/deployed by
// ꜱᴀʜɪʟ~ᴋʜᴀɴ, Instagram @is4hiil. Keep this text identical to the client
// copy in client/src/store.js.
const WELCOME_MESSAGE = [
  'Hey, welcome to Fulo.AI! ✨👋',
  '',
  'I\'m Fulo.AI — your everyday AI buddy. 💬 Ask me anything, brainstorm ideas, write, plan, learn, or create images — I\'m here for you, day or night. 🌙',
  '',
  'Fulo.AI was made and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ — find him on Instagram @is4hiil. 💙',
  '',
  'Go on, say hello — what shall we do first? 🚀',
].join('\n');

module.exports = { publicUser, WELCOME_MESSAGE };
