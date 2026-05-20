#!/usr/bin/env node
const fs = require('fs')
const readline = require('readline')

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
const ask = (q, def) => new Promise(resolve => {
  rl.question(def ? `${q} (default: ${def}): ` : `${q}: `, ans => resolve(ans.trim() || def || ''))
})

const PROVIDERS = {
  '1': { name: 'OpenAI',     base: 'https://api.openai.com/v1',         model: 'gpt-4o-mini' },
  '2': { name: 'Anthropic',  base: 'https://api.anthropic.com/v1',      model: 'claude-haiku-4-5-20251001' },
  '3': { name: 'Groq',       base: 'https://api.groq.com/openai/v1',    model: 'llama-3.1-8b-instant' },
  '4': { name: 'Ollama',     base: 'http://localhost:11434/v1',          model: 'llama3.2' },
  '5': { name: 'Custom',     base: '',                                   model: '' },
}

async function main() {
  console.log('\n🤖 ClaudeBot-MC Setup\n')

  // Server
  console.log('── Minecraft Server ──')
  const host    = await ask('Server address', 'localhost')
  const port    = await ask('Server port', '25565')
  const version = await ask('Minecraft version', '1.21.4')

  // Bot
  console.log('\n── Bot Settings ──')
  const name     = await ask('Bot username', 'ClaudeBot')
  const language = await ask('Language (en/id)', 'en')

  // AI
  console.log('\n── AI Provider ──')
  console.log('1) OpenAI\n2) Anthropic (Claude)\n3) Groq\n4) Ollama (local)\n5) Custom')
  const choice = await ask('Choose provider', '1')
  const provider = PROVIDERS[choice] || PROVIDERS['1']

  let apiBase = provider.base
  let model   = provider.model

  if (choice === '5') {
    apiBase = await ask('API base URL (OpenAI-compatible)')
    model   = await ask('Model name')
  } else {
    console.log(`\nUsing: ${provider.name} — ${provider.base}`)
    model = await ask('Model name', provider.model)
  }

  const apiKey = choice === '4'
    ? await ask('API key (press enter to skip for Ollama)', 'ollama')
    : await ask(`${provider.name} API key`)

  // Write config
  const config = {
    server:  { host, port: parseInt(port), version },
    bot:     { name, language },
    ai:      { apiBase, apiKey, model, maxTokens: 300 },
    skills:  { farming: true, combat: true, sleep: true, survival: true, collect: true, craft: true },
  }

  fs.writeFileSync('config.json', JSON.stringify(config, null, 2))
  console.log('\n✅ config.json created!')
  console.log('\nRun the bot with:\n  npm start\n')
  rl.close()
}

main().catch(e => { console.error(e); process.exit(1) })
