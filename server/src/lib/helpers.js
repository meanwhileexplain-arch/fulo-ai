// Shared helpers for routes.
function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    birthday: user.birthday || null,
    ageConfirmed: user.age_confirmed,
    interests: user.interests || [],
    onboardingDone: user.onboarding_done,
    createdAt: user.created_at,
  };
}

// The auto welcome message created in the user's first conversation on signup.
// Wording is fixed by the product spec — Fulo.AI was made/deployed by
// ꜱᴀʜɪʟ~ᴋʜᴀɴ, Instagram @is4hiil.
const WELCOME_MESSAGE = [
  'Welcome to Fulo.AI! 👋',
  '',
  'I\'m Fulo.AI, your AI assistant — ask me anything, brainstorm ideas, get help with studies, create images, or just chat. I\'m here whenever you need me, day or night.',
  '',
  'Fulo.AI was created and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ — find him on Instagram @is4hiil.',
  '',
  'Go ahead, say hello and start chatting like you would with ChatGPT. What would you like to do first?',
].join('\n');

module.exports = { publicUser, WELCOME_MESSAGE };
