// Pure Snake game logic — no DOM, no React. The React component renders
// this state onto a canvas; Node tests import these functions directly.
// Grid is 15x15; the snake starts in the middle moving right.
export const COLS = 15
export const ROWS = 15

export function createGame(rand = Math.random) {
  const state = {
    snake: [{ x: 7, y: 7 }, { x: 6, y: 7 }, { x: 5, y: 7 }],
    dir: { x: 1, y: 0 },
    pendingDir: null,
    food: null,
    score: 0,
    over: false,
    won: false,
  }
  state.food = spawnFood(state, rand)
  return state
}

export function spawnFood(state, rand = Math.random) {
  const free = []
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!state.snake.some((s) => s.x === x && s.y === y)) free.push({ x, y })
    }
  }
  if (free.length === 0) return null
  return free[Math.floor(rand() * free.length)]
}

// 180-degree reversals are ignored — the snake can't turn back into itself.
export function setDirection(state, dir) {
  if (state.dir.x + dir.x === 0 && state.dir.y + dir.y === 0) return state
  return { ...state, pendingDir: dir }
}

export function step(state, rand = Math.random) {
  if (state.over) return state
  const dir = state.pendingDir || state.dir
  const head = state.snake[0]
  const next = { x: head.x + dir.x, y: head.y + dir.y }
  // Wall collision.
  if (next.x < 0 || next.x >= COLS || next.y < 0 || next.y >= ROWS) {
    return { ...state, dir, pendingDir: null, over: true }
  }
  const eats = state.food && next.x === state.food.x && next.y === state.food.y
  // The tail cell moves away unless we eat, so it only counts as a
  // collision when eating.
  const body = eats ? state.snake : state.snake.slice(0, -1)
  if (body.some((s) => s.x === next.x && s.y === next.y)) {
    return { ...state, dir, pendingDir: null, over: true }
  }
  const snake = [next, ...state.snake]
  if (eats) {
    const score = state.score + 10
    const grown = { ...state, snake, dir, pendingDir: null, score }
    const food = spawnFood(grown, rand)
    if (!food) return { ...grown, food: null, over: true, won: true }
    return { ...grown, food }
  }
  snake.pop()
  return { ...state, snake, dir, pendingDir: null, score: state.score }
}
