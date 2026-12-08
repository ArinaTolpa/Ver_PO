// Minimal TypeScript loader for Node's built-in test runner.
// Keeps the project free of an additional test-framework dependency.
const ts = require('typescript');
const Module = require('node:module');
const originalLoad = Module._load;
// Classifier unit tests inject a fake model; a tiny tensor facade avoids initializing
// TensorFlow's browser/Node backends in the Node test process.
Module._load = function(request, parent, isMain) {
  if (request === '@tensorflow/tfjs') {
    return {
      tensor2d(values, shape) {
        return { values, shape, dispose() {} };
      },
      ready: async () => {},
      loadLayersModel: async () => { throw new Error('Model loading is covered by browser/runtime verification'); },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

require.extensions['.ts'] = function (module, filename) {
  const fs = require('node:fs');
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      verbatimModuleSyntax: false,
    },
    fileName: filename,
  });
  module._compile(compiled.outputText, filename);
};
