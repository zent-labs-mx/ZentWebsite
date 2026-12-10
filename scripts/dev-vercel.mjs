import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const envFile = '.env.local'
if (!existsSync(envFile)) {
  console.error('Falta .env.local en la raíz del proyecto. Crea el archivo con la configuración local de R2 y Firebase.')
  process.exit(1)
}

try {
  process.loadEnvFile(envFile)
} catch (error) {
  console.error(`No se pudo cargar .env.local: ${error.message}`)
  process.exit(1)
}

const cli = process.platform === 'win32' ? 'vercel.cmd' : 'vercel'
const child = spawn(cli, ['dev', '--local', '--listen', '3000', '--local-config', 'vercel.dev.json'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: process.env,
})

child.on('error', (error) => {
  console.error(`No se pudo iniciar Vercel CLI: ${error.message}`)
  process.exit(1)
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 1)
})
