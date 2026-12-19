// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Zero-dependency bundler: turns src/*.js ES modules + template.html into a single
// offline-ready index.html (works from file:// and inside sandboxed iframe previews).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(root, 'src');
const modules = new Map();

function resolveModule(fromFile, spec) {
  const abs = path.resolve(path.dirname(fromFile), spec);
  return path.relative(srcDir, abs).split(path.sep).join('/');
}

function loadModule(rel) {
  if (modules.has(rel)) return;
  const abs = path.join(srcDir, rel);
  let code = fs.readFileSync(abs, 'utf8');
  const deps = [];
  const exported = new Set();

  // Strip block/line comments carefully is unnecessary if we only anchor import/export at line starts.
  code = code.replace(/^\s*import\s+\{([^}]+)\}\s+from\s+['"](\.[^'"]+)['"];?\s*$/gm, (_, names, spec) => {
    const dep = resolveModule(abs, spec);
    deps.push(dep);
    const bindings = names.split(',').map(s => s.trim()).filter(Boolean).map(part => {
      const m = part.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
      if (!m) throw new Error(`Unsupported import binding: ${part}`);
      return `${m[1]}: ${m[2] || m[1]}`;
    }).join(', ');
    return `const { ${bindings} } = __load(${JSON.stringify(dep)});`;
  });

  code = code.replace(/^\s*import\s+\*\s+as\s+([\w$]+)\s+from\s+['"](\.[^'"]+)['"];?\s*$/gm, (_, ns, spec) => {
    const dep = resolveModule(abs, spec);
    deps.push(dep);
    return `const ${ns} = __load(${JSON.stringify(dep)});`;
  });

  code = code.replace(/^\s*import\s+['"](\.[^'"]+)['"];?\s*$/gm, (_, spec) => {
    const dep = resolveModule(abs, spec);
    deps.push(dep);
    return `__load(${JSON.stringify(dep)});`;
  });

  code = code.replace(/^(\s*)export\s+(const|let|var)\s+([\w$]+)/gm, (_, ws, kind, name) => {
    exported.add(name);
    return `${ws}${kind} ${name}`;
  });

  code = code.replace(/^(\s*)export\s+(async\s+function|function)\s+([\w$]+)/gm, (_, ws, kind, name) => {
    exported.add(name);
    return `${ws}${kind} ${name}`;
  });

  code = code.replace(/^(\s*)export\s+class\s+([\w$]+)/gm, (_, ws, name) => {
    exported.add(name);
    return `${ws}class ${name}`;
  });

  code = code.replace(/^\s*export\s+\{([^}]+)\};?\s*$/gm, (_, names) => {
    return names.split(',').map(s => s.trim()).filter(Boolean).map(part => {
      const m = part.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
      const local = m[1];
      const pub = m[2] || m[1];
      exported.add(pub);
      return `__exports.${pub} = ${local};`;
    }).join('\n');
  });

  if (/^\s*(import|export)\s/m.test(code)) {
    const bad = code.split('\n').find(l => /^\s*(import|export)\s/.test(l));
    throw new Error(`Unhandled import/export in ${rel}: ${bad}`);
  }

  modules.set(rel, { rel, deps, code, exported: [...exported] });
  for (const d of deps) loadModule(d);
}

loadModule('main.js');

const ordered = [];
const visiting = new Set();
const visited = new Set();
function visit(rel) {
  if (visited.has(rel)) return;
  if (visiting.has(rel)) throw new Error(`Circular import involving ${rel}`);
  visiting.add(rel);
  for (const d of modules.get(rel).deps) visit(d);
  visiting.delete(rel);
  visited.add(rel);
  ordered.push(rel);
}
for (const rel of modules.keys()) visit(rel);

let bundle = `(function(){\n"use strict";\nconst __cache = Object.create(null);\n`;
for (const rel of ordered) {
  const mod = modules.get(rel);
  bundle += `\n// ---- ${rel} ----\n__cache[${JSON.stringify(rel)}] = (function(){\nconst __exports = {};\n${mod.code}\n`;
  for (const name of mod.exported) bundle += `__exports.${name} = ${name};\n`;
  bundle += `return __exports;\n});\n`;
}
bundle += `\nfunction __load(rel){ const v = __cache[rel]; return typeof v === 'function' ? (__cache[rel] = v()) : v; }\n`;
// Execute in topological order; functions referencing later globals are called after boot.
for (const rel of ordered) bundle += `__load(${JSON.stringify(rel)});\n`;
bundle += `})();\n`;

// Fail fast on any syntax error in the exact emitted IIFE before touching index.html.
new vm.Script(bundle, { filename: 'efir-bundle.js' });

const css = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
// Keep the menu landscape available in the standalone offline HTML too.
html = html.replace(/src="\.\/src\/assets\/(menu-[\w-]+\.(jpg|png))"/g, (_, file, ext) => {
  const data = fs.readFileSync(path.join(srcDir, 'assets', file)).toString('base64');
  return `src="data:image/${ext === 'jpg' ? 'jpeg' : 'png'};base64,${data}"`;
});
html = html.replace('<link rel="stylesheet" href="./src/styles.css">', () => `<style>\n${css}\n</style>`);
html = html.replace('<script type="module" src="./src/main.js"></script>', () => `<script>\n${bundle.replace(/<\/script/gi, '<\\/script')}\n</script>`);

fs.writeFileSync(path.join(root, 'index.html'), html);
console.log(`Built index.html (${(html.length / 1024).toFixed(1)} KB, ${ordered.length} modules)`);
