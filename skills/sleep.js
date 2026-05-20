const { goals } = require('mineflayer-pathfinder')
const { defaultMovements } = require('../lib/movements')
const { rememberLocation, getNearestKnownBlock, mem } = require('../lib/memory')
const Vec3 = require('vec3')

const BED_NAMES = [
  'white_bed','orange_bed','magenta_bed','light_blue_bed','yellow_bed','lime_bed',
  'pink_bed','gray_bed','light_gray_bed','cyan_bed','purple_bed','blue_bed',
  'brown_bed','green_bed','red_bed','black_bed',
]

function isNight(bot) {
  const t = bot.time?.timeOfDay ?? 0
  return t >= 12542 && t <= 23460
}

async function trySleep(bot, state) {
  if (!bot.entity || state.isSleeping || state.isFighting || !isNight(bot)) return

  // Try known bed first
  let bed = null
  const known = getNearestKnownBlock(bot, mem.world.beds)
  if (known) {
    const b = bot.blockAt(new Vec3(known.x, known.y, known.z))
    if (b && BED_NAMES.includes(b.name)) bed = b
  }
  if (!bed) {
    bed = bot.findBlock({
      matching: BED_NAMES.map(n => bot.registry.blocksByName[n]?.id).filter(Boolean),
      maxDistance: 32,
    })
  }
  if (!bed) return

  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(bed.position.x, bed.position.y, bed.position.z, 2))
  } catch { state.isMoving = false; return }
  state.isMoving = false

  try {
    await bot.sleep(bed)
    state.isSleeping = true
    rememberLocation(mem.world.beds, bed.position)
    const lang = bot._cfg?.language
    bot.chat(lang === 'id' ? 'Udah malam, tidur dulu ya~ 🌙' : 'Good night everyone! 🌙')
  } catch (e) {
    console.error(`[Sleep] ${e.message}`)
  }
}

async function wakeUp(bot, state) {
  try { if (bot.isSleeping) await bot.wake() } catch {}
  state.isSleeping = false; state.isMoving = false
  bot.chat(bot._cfg?.language === 'id' ? 'Selamat pagi! ☀️' : 'Good morning! ☀️')
}

module.exports = {
  name: 'sleep',
  isNight,

  survivalCheck(bot, state) {
    // Sync isSleeping flag
    if (state.isSleeping && !bot.isSleeping) {
      state.isSleeping = false; state.isMoving = false
    }
  },

  async autonomousCheck(bot, state) {
    if (isNight(bot) && !state.isSleeping && !state.isFighting) {
      await trySleep(bot, state)
    }
    if (!isNight(bot) && state.isSleeping) {
      await wakeUp(bot, state)
    }
  },

  trySleep, wakeUp,
}
