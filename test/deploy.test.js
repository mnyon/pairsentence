import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseArgs,targetDirectory,verifyTarget} from '../tools/deploy.mjs';

test('deploy arguments use --to and optional safety flags',()=>{
  assert.deepEqual(parseArgs(['--to','C:/plugin','--force','--dry-run']),{to:'C:/plugin',dryRun:true,force:true,help:false});
  assert.equal(parseArgs(['--to=C:/plugin']).to,'C:/plugin');
  assert.equal(parseArgs(['C:/plugin']).to,'C:/plugin');
  assert.equal(parseArgs(['--help']).help,true);
});

test('deploy uses the exact directory passed by the user',()=>{
  assert.equal(targetDirectory('"C:/custom-dir"'),path.resolve('C:/custom-dir'));
  assert.throws(()=>targetDirectory(''),/--to/);
});

test('deploy refuses unknown plugin directories unless forced',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pairsentence-deploy-'));
  const empty=path.join(tmp,'empty');fs.mkdirSync(empty);
  assert.doesNotThrow(()=>verifyTarget(empty));
  const noManifest=path.join(tmp,'no-manifest');fs.mkdirSync(noManifest);fs.writeFileSync(path.join(noManifest,'old.js'),'x');
  assert.throws(()=>verifyTarget(noManifest),/没有 plugin.json/);
  const own=path.join(tmp,'pairsentence');fs.mkdirSync(own);fs.writeFileSync(path.join(own,'plugin.json'),JSON.stringify({name:'pairsentence'}));
  assert.doesNotThrow(()=>verifyTarget(own));
  const other=path.join(tmp,'other');fs.mkdirSync(other);fs.writeFileSync(path.join(other,'plugin.json'),JSON.stringify({name:'gamify-for-siyuan'}));
  assert.throws(()=>verifyTarget(other),/gamify-for-siyuan/);
  assert.doesNotThrow(()=>verifyTarget(other,true));
});
