import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
for (const [slug, title] of [['prijzen', 'Prijzen'], ['inloggen', 'Inloggen'], ['registreren', 'Registreren']]) {
  const page = source.replace('<title>SpeechOS | AI-audiostudio</title>', '<title>' + title + ' | SpeechOS</title>')
    .replace('<meta property="og:url" content="https://speech.jamaldrenthe.com/" />',
      '<meta property="og:url" content="https://speech.jamaldrenthe.com/' + slug + '/" />');
  const output = new URL('../dist/' + slug + '/', import.meta.url);
  await mkdir(output, { recursive: true });
  await writeFile(new URL('index.html', output), page);
}
