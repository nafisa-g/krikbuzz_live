// `npm run dev`: starts the API server and the React dev server together,
// so the site never opens without its server. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const jobs = [
  ['server', 'npm -w server run dev'],
  ['client', 'npm -w client run dev'],
];

const children = jobs.map(([name, command]) => {
  // shell: true so that `npm` is found on Windows, where it is npm.cmd.
  const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const print = (stream, out) => stream.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) if (line.trim()) out.write(`[${name}] ${line}\n`);
  });
  print(child.stdout, process.stdout);
  print(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (code) console.error(`[${name}] stopped with exit code ${code}. Read the lines above for the reason.`);
  });
  return child;
});

function stopAll() {
  for (const child of children) child.kill();
  process.exit(0);
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
