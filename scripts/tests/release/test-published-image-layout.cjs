'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');

test('a published image reads its measurement before React Native recycles the layout event', () => {
  const source = fs.readFileSync('src/features/learning/PublishedArticleImage.tsx', 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const updates = [];
  const react = { useState: initial => [initial, update => updates.push(update)] };
  const jsx = (_type, props) => props;
  const dependencies = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Image: 'Image', View: 'View' },
    '../../components/ui/BloomText': { BloomText: 'Text' },
    './articleImageGeometry.cjs': require('../../../src/features/learning/articleImageGeometry.cjs'),
  };
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: name => dependencies[name] });
  const frame = exports.PublishedImageFrame({ asset: {}, src: 'fixture', colors: {} });
  const layout = { nativeEvent: { layout: { width: 183 } } };
  frame.onLayout(layout);
  layout.nativeEvent = null;

  assert.equal(updates.length, 1);
  assert.equal(updates[0](0), 183);
  assert.equal(updates[0](183.2), 183.2);
});
