import { mkdir, readFile, writeFile } from 'node:fs/promises';

let page = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
page = page.replace('<title>SpeechOS | AI-audiostudio</title>', '<title>Prijzen | SpeechOS</title>')
  .replace('<meta property="og:url" content="https://speech.jamaldrenthe.com/" />',
    '<meta property="og:url" content="https://speech.jamaldrenthe.com/prijzen/" />');
const output = new URL('../dist/prijzen/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), page);
