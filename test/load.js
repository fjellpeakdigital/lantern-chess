// Loads the browser source files into one context for Node tests.
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function load(files) {
  const dir = path.join(__dirname, '..', 'src');
  let code = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
  const names = [];
  for (const m of code.matchAll(/^(?:const|let|class|(?:async\s+)?function)\s+([A-Za-z_$][\w$]*)/gm)) names.push(m[1]);
  for (const line of code.split('\n')) if (/^const /.test(line)) for (const m of line.matchAll(/\b([A-Z][A-Z0-9_]*)\s*=\s/g)) names.push(m[1]);
  code += '\n;globalThis.__x = {' + [...new Set(names)].join(',') + '};';
  const ctx = { console, Math, Date, performance: require('perf_hooks').performance };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.__x;
};
