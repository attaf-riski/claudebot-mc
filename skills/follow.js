const { goals } = require('mineflayer-pathfinder')
const { defaultMovements } = require('../lib/movements')
const config = require('../lib/config')

function start(bot, state, username) {
  state.followTarget = username
  if (state.followInterval) clearInterval(state.followInterval)
  state.followInterval = setInterval(async () => {
    if (!state.followTarget || !bot.entity) return
    const player = bot.players[state.followTarget]
    if (!player?.entity) return
    const dist = player.entity.position.distanceTo(bot.entity.position)
    if (dist < 3 || state.isMoving || state.isFighting) return
    state.isMoving = true
    try {
      bot.pathfinder.setMovements(defaultMovements(bot))
      await bot.pathfinder.goto(new goals.GoalNear(
        player.entity.position.x, player.entity.position.y, player.entity.position.z, 2
      ))
    } catch {} finally { state.isMoving = false }
  }, 1000)
}

function stop(state) {
  if (state.followInterval) { clearInterval(state.followInterval); state.followInterval = null }
  state.followTarget = null
}

module.exports = {
  name: 'follow',
  taskTypes: ['follow', 'come'],
  start, stop,

  async executeTask(bot, state, task, requester) {
    if (task.type === 'follow') {
      start(bot, state, requester)
      return
    }
    if (task.type === 'come') {
      const player = bot.players[requester]
      if (!player?.entity) return
      state.isMoving = true
      try {
        bot.pathfinder.setMovements(defaultMovements(bot))
        await bot.pathfinder.goto(new goals.GoalNear(
          player.entity.position.x, player.entity.position.y, player.entity.position.z, 3
        ))
      } catch {} finally { state.isMoving = false }
    }
  },
}
