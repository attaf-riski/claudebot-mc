const { goals } = require('mineflayer-pathfinder')
const { defaultMovements } = require('../lib/movements')
const { rememberLocation, getNearestKnownBlock, mem } = require('../lib/memory')
const Vec3 = require('vec3')

async function depositToChest(bot, state, requester) {
  if (!bot.entity) return

  let chestBlock = null
  const known = getNearestKnownBlock(bot, mem.world.chests)
  if (known) {
    const b = bot.blockAt(new Vec3(known.x, known.y, known.z))
    if (b && (b.name === 'chest' || b.name === 'trapped_chest')) chestBlock = b
  }
  if (!chestBlock) {
    chestBlock = bot.findBlock({
      matching: ['chest','trapped_chest'].map(n => bot.registry.blocksByName[n]?.id).filter(Boolean),
      maxDistance: 64,
    })
  }

  const lang = bot._cfg?.language
  if (!chestBlock) {
    bot.chat(lang === 'id'
      ? `Tidak nemu chest${requester ? ` ${requester}` : ''}, item masih di inventoriku!`
      : `Can't find a chest${requester ? ` ${requester}` : ''}, keeping items in inventory!`)
    return
  }

  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 2))
  } catch (e) {
    state.isMoving = false
    bot.chat(lang === 'id' ? 'Tidak bisa mencapai chest...' : "Can't reach the chest...")
    return
  }
  state.isMoving = false

  rememberLocation(mem.world.chests, chestBlock.position)

  try {
    const chest = await bot.openChest(chestBlock)
    let deposited = 0
    for (const item of (bot.inventory?.items() || [])) {
      try { await chest.deposit(item.type, null, item.count); deposited += item.count } catch {}
    }
    chest.close()
    bot.chat(deposited > 0
      ? (lang === 'id' ? `Sudah masukin ${deposited} item ke chest!${requester ? ` Selesai ${requester} ✅` : ' ✅'}` : `Deposited ${deposited} items to chest!${requester ? ` Done ${requester} ✅` : ' ✅'}`)
      : (lang === 'id' ? 'Chest penuh atau inventory kosong.' : 'Chest full or nothing to deposit.')
    )
  } catch (e) {
    bot.chat(lang === 'id' ? `Gagal buka chest: ${e.message}` : `Failed to open chest: ${e.message}`)
  }
}

module.exports = {
  name: 'deposit',
  taskTypes: ['deposit'],
  depositToChest,

  async executeTask(bot, state, task, requester) {
    await depositToChest(bot, state, requester)
  },
}
