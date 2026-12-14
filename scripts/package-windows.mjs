import { cp, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import electron from 'electron';

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Run this packaging command on Windows x64.');
}

const project = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'));
const release = join(project, 'release', `Drafts-${version}-win-x64`);
await mkdir(dirname(release), { recursive: true });
try {
  await mkdir(release);
} catch (error) {
  if (error.code === 'EEXIST') throw new Error(`Move the previous build out of ${release} before packaging again.`);
  throw error;
}

await cp(dirname(electron), release, { recursive: true });
await rename(join(release, 'electron.exe'), join(release, 'Drafts.exe'));
const application = join(release, 'resources', 'app');
await mkdir(application, { recursive: true });
for (const entry of ['dist', 'dist-electron', 'assets']) {
  await cp(join(project, entry), join(application, entry), { recursive: true });
}
await writeFile(join(application, 'package.json'), JSON.stringify({
  name: 'drafts-desktop', productName: 'Drafts', version, main: 'dist-electron/main.js',
}, null, 2));
const lock = JSON.parse(await readFile(join(project, 'package-lock.json'), 'utf8'));
const notices = ['Drafts desktop renderer third-party license notices'];
for (const [path, metadata] of Object.entries(lock.packages)) {
  if (!path || metadata.dev) continue;
  const directory = join(project, path);
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT' && metadata.optional) return [];
    throw error;
  });
  for (const entry of entries) {
    if (!entry.isFile() || !/^(licen[cs]e|ofl|copying)([.-]|$)/i.test(entry.name)) continue;
    const label = path.split('node_modules/').at(-1) + ' ' + metadata.version;
    notices.push(label + '\n' + await readFile(join(directory, entry.name), 'utf8'));
  }
}
await writeFile(join(release, 'Third-party licenses.txt'), notices.join('\n\n' + '='.repeat(60) + '\n\n'));
await cp(join(project, 'PORTABLE-README.txt'), join(release, 'Start here.txt'));
console.log(`Windows build ready: ${join(release, 'Drafts.exe')}`);
