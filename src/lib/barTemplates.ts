// Barrel so consumers import 'ollave/lib/barTemplates' (the package exports
// entry "./lib/barTemplates" points at this file; the implementation lives in
// the barTemplates/ directory). Deliberately NOT re-exported from the lib
// index: index would then import the templates' fetch/propagate machinery on
// every lib consumer.
export * from './barTemplates/index'
