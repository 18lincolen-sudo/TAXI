import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(repositoryRoot, 'GS');
const modulesPath = path.join(sourceRoot, 'modules.json');

const listGsFiles = async (directory) => {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listGsFiles(entryPath);
    return entry.isFile() && entry.name.endsWith('.gs') ? [entryPath] : [];
  }));
  return nested.flat();
};

export const packageGas = async (outputPath) => {
  const mapping = JSON.parse(await fs.readFile(modulesPath, 'utf8'));
  if (mapping.formatVersion !== 1 || !Array.isArray(mapping.modules)) {
    throw new Error('GS module map has an unsupported format.');
  }

  const mappedFiles = mapping.modules.flatMap((module) => module.files);
  if (mappedFiles.some((file) => path.isAbsolute(file) || file.split(/[\\/]/).includes('..'))) {
    throw new Error('GS module map contains a path outside its source root.');
  }

  const actualFiles = (await listGsFiles(sourceRoot))
    .map((file) => path.relative(sourceRoot, file).split(path.sep).join('/'))
    .sort();
  const expectedFiles = [...mappedFiles].sort();
  if (new Set(mappedFiles).size !== mappedFiles.length) {
    throw new Error('GS module map contains duplicate source files.');
  }
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    throw new Error('GS module map does not match the complete .gs source inventory.');
  }

  const manifestPath = path.join(sourceRoot, mapping.manifest);
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  if (manifest.runtimeVersion !== 'V8') {
    throw new Error('GS Apps Script manifest must use the V8 runtime.');
  }

  const target = path.resolve(outputPath);
  const sourceRelative = path.relative(sourceRoot, target);
  if (!sourceRelative.startsWith('..') && !path.isAbsolute(sourceRelative)) {
    throw new Error('Package output must be outside GS.');
  }
  if (target === sourceRoot || target.startsWith(`${sourceRoot}${path.sep}`)) {
    throw new Error('Package output cannot overwrite the GAS source tree.');
  }

  await fs.mkdir(target, { recursive: true });
  const existingEntries = await fs.readdir(target);
  if (existingEntries.length > 0) {
    throw new Error(`Package output directory is not empty: ${target}`);
  }

  for (const file of mappedFiles) {
    const sourcePath = path.join(sourceRoot, file);
    const destinationPath = path.join(target, file);
    await fs.mkdir(path.dirname(destinationPath), { recursive: true });
    await fs.copyFile(sourcePath, destinationPath);
  }
  await fs.copyFile(manifestPath, path.join(target, 'appsscript.json'));
  return { outputPath: target, sourceCount: mappedFiles.length };
};

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const outputArgIndex = process.argv.indexOf('--output');
  const outputPath = outputArgIndex >= 0
    ? process.argv[outputArgIndex + 1]
    : path.join(repositoryRoot, 'GS-package');
  if (!outputPath || outputPath.startsWith('--')) {
    throw new Error('Provide an output directory after --output.');
  }
  const result = await packageGas(outputPath);
  console.log(`Packaged ${result.sourceCount} GAS source files at ${result.outputPath}`);
}
