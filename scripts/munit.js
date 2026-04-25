#!/usr/bin/env node
// Run MUnit suites via a one-shot Maven container (no Maven on host required).
// Mounts the Mule project, runs `mvn -B test`. Works on Windows / macOS / Linux.
const { spawnSync } = require('child_process');
const path = require('path');

const project = process.argv[2]; // 'mule-learning' or 'migration/mule-app'
if (!project) {
  console.error('Usage: node scripts/munit.js <mule-learning|migration/mule-app>');
  process.exit(2);
}

const projectDir = path.resolve(__dirname, '..', project);
const args = [
  'run', '--rm',
  '-v', `${projectDir}:/build`,
  '-v', `${path.resolve(process.env.HOME || process.env.USERPROFILE, '.m2')}:/root/.m2`,
  '-w', '/build',
  'maven:3.8-eclipse-temurin-11',
  'mvn', '-B', 'test',
];

console.log(`> docker ${args.join(' ')}`);
const r = spawnSync('docker', args, { stdio: 'inherit' });
process.exit(r.status ?? 1);
