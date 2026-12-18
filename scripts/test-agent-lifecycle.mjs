// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = mkdtempSync(path.join(os.tmpdir(), 'devmind-lifecycle-'));
process.env.DEVMIND_DATA_DIR = dir;
try {
  const { DevMindStore } = await import('../server/agentOrchestrator.ts');
  const store = new DevMindStore();
  const project = store.createProject({name:'lifecycle', files:[{path:'empty.ts',content:''},{path:'tests/sample.test.ts',content:'export const test = true;'}]});
  const config = {provider:'custom',baseUrl:'http://localhost:12345/v1',model:'fixture',apiKey:'fixture',configured:true};
  const result = edits => ({data:{planSteps:['Update'],rootCauses:['Example'],edits,remainingRisks:[]},provider:'custom',model:'fixture',promptTokens:10,completionTokens:10,costUsd:0});
  let resolve;
  store.aiRouter.generateJson = () => new Promise(r => {resolve=r;});
  const events=[];
  store.events.on('sync', e => events.push(e));
  const pending = store.startAutonomousTask({projectId:project.id,title:'cancel',description:'Cancel slow provider'},config);
  const running = [...store.tasks.values()].at(-1);
  assert(events.some(e=>e.type==='task_updated'), 'planning event before provider finishes');
  store.cancelTask(running.id);
  assert.equal((await Promise.race([pending, new Promise((_, reject) => setTimeout(() => reject(new Error('Cancellation did not release task request')), 1000))])).status,'cancelled');
  resolve(result([{filePath:'empty.ts',newContent:'do not apply',rationale:'fixture'}]));
  assert.equal(project.files.find(f=>f.path==='empty.ts').content,'');
  store.aiRouter.generateJson = async () => result([{filePath:'empty.ts',newContent:'export const ok = true;',rationale:'fixture'},{filePath:'new.ts',newContent:'export {};',rationale:'fixture'}]);
  const task = await store.startAutonomousTask({projectId:project.id,title:'edit',description:'Edit'},config);
  await store.decideApproval(task.approvals[0].id,'approve');
  assert.equal(task.status,'completed');
  assert.equal(task.finalReport.verificationPassed,false);
  assert.equal(store.cancelTask(task.id).status,'completed');
  store.rollbackTask(task.id);
  assert(project.files.some(f=>f.path==='empty.ts' && f.content===''), 'rollback retains preexisting empty file');
  assert(!project.files.some(f=>f.path==='new.ts'), 'rollback removes newly created file');
  store.tasks.set('interrupted', {...task,id:'interrupted',status:'planning'});
  store.flushToDisk();
  const restored = new DevMindStore();
  assert.equal(restored.tasks.get('interrupted').status, 'failed');
  assert.match(restored.tasks.get('interrupted').errorMessage, /restart/);
  assert(restored.getProject(project.id).files.some(f=>f.path==='tests/sample.test.ts'), 'restart preserves user test files');
  store.aiRouter.generateJson = async () => result([{filePath:'../escape.ts',newContent:'escape',rationale:'fixture'}]);
  const unsafe = await store.startAutonomousTask({projectId:project.id,title:'unsafe',description:'unsafe'},config);
  assert.equal(unsafe.status,'failed');
  assert.match(unsafe.errorMessage,/traversal/);
  console.log('PASS: planning events, in-flight cancellation, approval/apply, honest verification, rollback, restart preservation, path validation');
} finally { rmSync(dir,{recursive:true,force:true}); }
