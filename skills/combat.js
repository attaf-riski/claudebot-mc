const { goals } = require('mineflayer-pathfinder')
const { defaultMovements } = require('../lib/movements')

const HOSTILE_MOBS = new Set([
  'zombie','skeleton','creeper','spider','cave_spider','enderman','witch',
  'drowned','husk','stray','pillager','vindicator','phantom','slime',
  'magma_cube','blaze','ghast','piglin_brute','zombified_piglin',
])

const WEAPONS = [
  'netherite_sword','diamond_sword','iron_sword','golden_sword','stone_sword','wooden_sword',
  'netherite_axe','diamond_axe','iron_axe','golden_axe','stone_axe','wooden_axe',
]

function equipBestWeapon(bot) {
  for (const w of WEAPONS) {
    const item = bot.inventory?.items().find(i => i.name === w)
    if (item) { bot.equip(item, 'hand').catch(() => {}); return }
  }
}

async function fight(bot, state, mob) {
  if (state.isFighting || !mob?.isValid) return
  state.isFighting = true; state.isMoving = true
  equipBestWeapon(bot)
  try {
    if (bot.health < 6) {
      const lang = bot._cfg?.language
      bot.chat(lang === 'id' ? 'HP kritis, kabur dulu!' : 'Low HP, retreating!')
      const pos = bot.entity.position
      const away = pos.offset(pos.x - mob.position.x, 0, pos.z - mob.position.z).normalize().scale(15)
      bot.pathfinder.setMovements(defaultMovements(bot))
      await bot.pathfinder.goto(new goals.GoalXZ(Math.round(pos.x + away.x), Math.round(pos.z + away.z)))
      return
    }
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(mob.position.x, mob.position.y, mob.position.z, 2))
    let hits = 0
    while (mob.isValid && bot.health > 4 && hits < 20) {
      await bot.attack(mob); hits++
      await new Promise(r => setTimeout(r, 500))
      if (mob.position.distanceTo(bot.entity.position) > 4) {
        try { await bot.pathfinder.goto(new goals.GoalNear(mob.position.x, mob.position.y, mob.position.z, 2)) } catch {}
      }
    }
    if (!mob.isValid) bot.chat(bot._cfg?.language === 'id' ? `Berhasil bunuh ${mob.name}! 💪` : `Killed ${mob.name}! 💪`)
  } catch (e) {
    console.error(`[Combat] ${e.message}`)
  } finally {
    state.isFighting = false; state.isMoving = false
  }
}

module.exports = {
  name: 'combat',

  combatCheck(bot, state) {
    if (!bot.entity || state.isFighting || state.isSleeping) return
    const hostile = bot.nearestEntity(e =>
      e.type === 'mob' && HOSTILE_MOBS.has(e.name) && e.position.distanceTo(bot.entity.position) < 12
    )
    if (hostile) fight(bot, state, hostile)
  },
}
