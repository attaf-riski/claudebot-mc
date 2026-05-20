// Shared mutable state — passed to all skills
module.exports = {
  isMoving:    false,
  isFighting:  false,
  isSleeping:  false,
  isThinking:  false,
  followTarget:  null,
  followInterval: null,
  activeTask:  null,
  taskQueue:   [],

  isBusy() {
    return this.isMoving || this.isFighting || this.isSleeping ||
           this.activeTask !== null || this.taskQueue.length > 0
  },

  reset() {
    this.isMoving   = false
    this.isFighting = false
    this.taskQueue  = []
    this.activeTask = null
  },
}
