// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import assert from 'node:assert/strict';
import test from 'node:test';
import { ExtensionHost } from '../server/extensionHost.ts';

const samples = [
  ['merge-markers', 'app.js', '<<<<<<< HEAD'],
  ['debugger-statements', 'app.js', 'debugger;'],
  ['focused-tests', 'app.test.ts', 'test.only("sample")'],
  ['skipped-tests', 'app.test.ts', 'it.skip("sample")'],
  ['console-traces', 'app.ts', 'console.debug("sample")'],
  ['python-breakpoints', 'app.py', 'breakpoint()'],
  ['python-bare-except', 'app.py', 'except:'],
  ['yaml-indentation', 'build.yaml', '\tfoo: true'],
  ['css-important', 'main.css', 'color: red !important;'],
  ['typescript-suppressions', 'app.ts', '// @ts-ignore'],
  ['placeholder-links', 'index.html', '<a href="#">Home</a>'],
  ['markdown-headings', 'README.md', '#Overview'],
];
for (const [slug, path, content] of samples) {
  test(slug + ' scans, refreshes and respects enablement', () => {
    const host = new ExtensionHost();
    const project = { name: 'fixture', files: [{ path, content: '\n' + content }] };
    const bridge = { getProject: () => project, saveFile: () => assert.fail('unexpected write') };
    const id = 'devmind.' + slug;
    const command = id + '.scan';
    host.installExtension(id, project);
    const result = host.executeCommand(command, 'fixture', bridge);
    const findings = result.snapshot.diagnostics.filter(item => item.extensionId === id);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].filePath, path);
    assert.equal(findings[0].line, 2);
    project.files[0].content = '';
    host.dispatchWorkspaceEvent('onFileSave', project, path);
    assert.ok(!host.getSnapshot().diagnostics.some(item => item.extensionId === id));
    host.toggleExtension(id, false);
    assert.throws(() => host.executeCommand(command, 'fixture', bridge), /enabled/);
    host.uninstallExtension(id);
    assert.ok(!host.getSnapshot().extensions.find(item => item.manifest.id === id).installed);
  });
}
