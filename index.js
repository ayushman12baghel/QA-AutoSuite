#!/usr/bin/env node

import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import { getBackendFiles } from './fileScanner.js';
import { generateUnitTest } from './watsonxClient.js';

const program = new Command();

program
  .name('qa-autosuite')
  .description('CLI tool to scan backend directories and generate AI-powered test cases')
  .version('1.0.0');

program
  .command('generate')
  .description('Scan a target directory for backend controllers and route files')
  .argument('<directory>', 'Path to the backend directory to scan')
  .action(async (directory) => {
    console.log(
      chalk.cyan.bold('\n⚡ QA-AutoSuite') +
      chalk.gray(' v1.0.0\n')
    );
    console.log(
      chalk.white('Scanning directory: ') +
      chalk.yellow.underline(directory) +
      '\n'
    );

    try {
      const files = getBackendFiles(directory);

      if (files.length === 0) {
        console.log(
          chalk.hex('#FFA500')('⚠  No matching backend files found in the target directory.\n')
        );
        console.log(
          chalk.gray('  Supported patterns: *Controller.java, *Route.js, *Routes.js, *.controller.ts\n')
        );
        return;
      }

      console.log(
        chalk.green.bold(`✔  Detected ${files.length} backend file(s):\n`)
      );

      files.forEach((file, idx) => {
        const num = chalk.gray(`  [${idx + 1}]`);
        const name = chalk.white.bold(file.fileName);
        const fp = chalk.gray(file.filePath);
        console.log(`${num} ${name}`);
        console.log(`      ${fp}\n`);
      });

      console.log(
        chalk.cyan('━'.repeat(50)) + '\n'
      );

      // --- Phase 2: AI Test Generation ---
      for (const file of files) {
        console.log(
          chalk.magenta(`🤖 Generating tests for `) +
          chalk.white.bold(file.fileName) +
          chalk.gray('...')
        );

        const testCode = await generateUnitTest(file.fileName, file.fileContent);

        // Build the tests/ directory alongside the source file
        const sourceDir = path.dirname(file.filePath);
        const testsDir = path.join(sourceDir, 'tests');
        if (!fs.existsSync(testsDir)) {
          fs.mkdirSync(testsDir, { recursive: true });
        }

        // Derive test file name (e.g. UserController.java -> UserController.test.java)
        const ext = path.extname(file.fileName);
        const baseName = path.basename(file.fileName, ext);
        const testFileName = `${baseName}.test${ext}`;
        const testFilePath = path.join(testsDir, testFileName);

        fs.writeFileSync(testFilePath, testCode, 'utf-8');

        console.log(
          chalk.green(`   ✔ Saved → `) +
          chalk.gray(testFilePath) +
          '\n'
        );
      }

      console.log(
        chalk.cyan('━'.repeat(50))
      );
      console.log(
        chalk.green.bold(`  ✔ All done! ${files.length} test file(s) generated.\n`)
      );
    } catch (err) {
      console.error(
        chalk.red.bold('✖  Error: ') + chalk.red(err.message) + '\n'
      );
      process.exit(1);
    }
  });

program.parse(process.argv);
