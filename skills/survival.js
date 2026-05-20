const { goals } = require('mineflayer-pathfinder')
const { defaultMovements } = require('../lib/movements')

const FOOD_ITEMS = [
  'cooked_beef','cooked_pork','cooked_chicken','cooked_mutton','cooked_rabbit',
  'bread','apple','carrot','baked_potato','beef','porkchop','chicken','mutton',
]
const PASSIVE_MOBS = ['cow','pig','chicken','sheep','rabbit']

function findFood(bot) {
  return (bot.inventory?.items() || []).find(i => FOOD_ITEMS.includes(i.name))
}

async function eat(bot) {
  const food = findFood(bot)
  if (!food) return false
  try {
    await bot.equip(food, 'hand')
    await bot.consume()
    return true
  } catch { return false }
}

async function escapeWater(bot, state) {
  if (state.isMoving) return
  state.isMoving = true
  try {
    bot.setControlState('jump', true)
    bot.setControlState('sprint', true)
    const pos = bot.entity.position
    for (let dy = 3; dy >= -1; dy--) {
      for (let r = 1; r <= 8; r++) {
        for (const [dx, dz] of [[r,0],[-r,0],[0,r],[0,-r]]) {
          const t = pos.offset(dx, dy, dz)
          const b = bot.blockAt(t), bb = bot.blockAt(t.offset(0,-1,0))
          if (b?.name === 'air' && bb?.name !== 'water' && bb?.name !== 'flowing_water') {
            try { await bot.pathfinder.goto(new goals.GoalBlock(Math.round(t.x), Math.round(t.y), Math.round(t.z))); return } catch {}
          }
        }
      }
    }
  } finally {
    bot.setControlState('jump', false)
    bot.setControlState('sprint', false)
    state.isMoving = false
  }
}

async function huntAnimal(bot, state) {
  if (state.isMoving || state.isFighting || !bot.entity) return
  const animal = bot.nearestEntity(e =>
    e.type === 'mob' && PASSIVE_MOBS.includes(e.name) && e.position.distanceTo(bot.entity.position) < 30
  )
  if (!animal) return
  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(animal.position.x, animal.position.y, animal.position.z, 2))
    for (let i = 0; i < 3; i++) {
      if (!animal.isValid) break
      await bot.attack(animal)
      await new Promise(r => setTimeout(r, 600))
    }
  } catch {} finally { state.isMoving = false }
  await new Promise(r => setTimeout(r, 1200))
  const drop = bot.nearestEntity(e => e.type === 'object' && e.objectType === 'Item' && e.position.distanceTo(bot.entity.position) < 10)
  if (drop) try { await bot.pathfinder.goto(new goals.GoalNear(drop.position.x, drop.position.y, drop.position.z, 1)) } catch {}
}

module.exports = {
  name: 'survival',

  async survivalCheck(bot, state) {
    if (!bot.entity) return

    // Anti-drown
    const block = bot.blockAt(bot.entity.position)
    if (block && (block.name === 'water' || block.name === 'flowing_water') && !state.isMoving) {
      await escapeWater(bot, state); return
    }

    if (bot.food <= 14) {
      const food = findFood(bot)
      if (food) { await eat(bot) }
      else if (bot.food <= 10 && !state.isMoving && !state.isFighting) {
        bot.chat(bot._cfg?.language === 'id' ? 'Lapar banget, mau cari makan...' : 'Very hungry, going to find food...')
        await huntAnimal(bot, state)
        await eat(bot)
      }
    }
  },

  // Exposed for other skills to use
  eat, huntAnimal,
}
