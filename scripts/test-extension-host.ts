// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import assert from 'node:assert/strict';
import { ExtensionHost, MARKETPLACE_CATALOG, checkEngineCompatibility } from '../server/extensionHost.ts';
import type { Project } from '../src/types/devmind.ts';

let project = {
  id: 'extension-test', name: 'Extension Test',
  files: [
    { path: 'src/main.ts', content: 'import z from "z";\nimport a from "a";\n\n// TODO: handle errors\nfetch("https://example.test");\ndebugger;\nconst message = "tab\tinside";  \n', language: 'typescript' },
    { path: 'package.json', content: '{"name":"sample"}', language: 'json' },
    { path: 'broken.json', content: '{bad}', language: 'json' },
    { path: 'Dockerfile', content: 'FROM node:latest\nADD . /app', language: 'dockerfile' },
    { path: 'app.py', content: 'try:\n    pass\nexcept:\n    print("failed")', language: 'python' },
  ], symbols: [], architecture: { nodes: [], edges: [] },
} as unknown as Project;
const bridge = {
  getProject: () => project,
  saveFile: (_id: string, path: string, content: string) => {
    project = { ...project, files: project.files.map(f => f.path === path ? { ...f, content } : f) };
    return project;
  },
};
let count = 0;
function test(name: string, run: () => void) { run(); count++; console.log(`PASS ${name}`); }
const host = new ExtensionHost();

test('all 44 native extensions install and execute a real command', () => {
  assert.equal(METADATA().length, 44);
  for (const manifest of MARKETPLACE_CATALOG) {
    assert.equal(manifest.verifiedPublisher, false);
    assert.equal(manifest.downloads, 0);
    host.installExtension(manifest.id, project);
    for (const cmd of manifest.contributes.commands) {
      const result = host.executeCommand(cmd.id, project.id, bridge, cmd.requiresActiveFile ? 'src/main.ts' : undefined);
      assert.equal(result.ok, true, cmd.id);
      assert.ok(!result.message.startsWith('Executed command '), cmd.id);
    }
  }
});
function METADATA() { return MARKETPLACE_CATALOG; }

test('scan returns actual file and line, then clears after source changes', () => {
  const result = host.executeCommand('devmind.debugger-statements.scan', project.id, bridge);
  const findings = result.snapshot.diagnostics.filter(d => d.extensionId === 'devmind.debugger-statements');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].filePath, 'src/main.ts');
  assert.ok(findings[0].line > 1);
  const file = project.files.find(f => f.path === 'src/main.ts')!;
  bridge.saveFile(project.id, file.path, file.content.replace('debugger;', ''));
  host.dispatchWorkspaceEvent('onFileSave', project, file.path);
  assert.equal(host.getSnapshot(project).diagnostics.filter(d => d.extensionId === 'devmind.debugger-statements').length, 0);
});

test('disabled and unregistered commands fail instead of reporting success', () => {
  host.toggleExtension('devmind.fetch-calls', false, project);
  assert.throws(() => host.executeCommand('devmind.fetch-calls.scan', project.id, bridge), /installed and enabled/);
  assert.throws(() => host.executeCommand('gitlens.showFileBlame', project.id, bridge), /not registered/);
});

test('mutating commands require the selected file and preserve tabs inside strings', () => {
  assert.throws(() => host.executeCommand('devmind.formatter.formatDocument', project.id, bridge), /Select an existing file/);
  host.executeCommand('devmind.formatter.formatDocument', project.id, bridge, 'src/main.ts');
  assert.ok(project.files[0].content.includes('"tab\tinside"'));
});

test('import organizer refuses side effect imports', () => {
  bridge.saveFile(project.id, 'src/main.ts', 'import "./polyfill";\nimport z from "z";\n');
  assert.throws(() => host.executeCommand('devmind.imports.organize', project.id, bridge, 'src/main.ts'), /Side-effect imports/);
});

test('JSON parse failures and source type mismatch are actionable', () => {
  assert.throws(() => host.executeCommand('devmind.formatter.formatDocument', project.id, bridge, 'broken.json'));
  assert.throws(() => host.executeCommand('devmind.spdx.insertHeader', project.id, bridge, 'package.json'), /source files only/);
  const json = host.executeCommand('devmind.json.validateAll', project.id, bridge);
  assert.equal(json.diagnosticsCount, 1);
});

test('empty persisted installations remain empty after restart', () => {
  const restarted = new ExtensionHost();
  restarted.hydratePersistedState([]);
  assert.equal(restarted.getSnapshot().extensions.filter(e => e.installed).length, 0);
});

test('exact engine versions include the patch version', () => {
  assert.equal(checkEngineCompatibility('2.1.1', '2.1.0').compatible, false);
  assert.equal(checkEngineCompatibility('2.1.0', '2.1.0').compatible, true);
});
console.log(`${count} extension host checks passed`);
