#!/usr/bin/env node

/**
 * @fileoverview QA-AutoSuite CLI Entry Point
 * 
 * This is the main command-line interface for QA-AutoSuite, an AI-powered test generation tool.
 * It provides a CLI command to scan backend directories, detect controller and route files,
 * and automatically generate comprehensive unit tests using IBM watsonx.ai Granite models.
 * 
 * The CLI leverages Commander.js for argument parsing, Chalk for colorized terminal output,
 * and integrates with the watsonxClient module for AI-powered test generation.
 * 
 * @module index
 * @requires dotenv/config - Environment variable configuration
 * @requires commander - CLI framework for building command-line interfaces
 * @requires chalk - Terminal string styling library for colorized output
 * @requires fs - Node.js file system module for file operations
 * @requires path - Node.js path module for file path manipulation
 * @requires ./fileScanner - Custom module for scanning and detecting backend files
 * @requires ./watsonxClient - Custom module for IBM watsonx.ai integration
 * 
 * @author QA-AutoSuite Team
 * @version 1.0.0
 * @license MIT
 * 
 * @example
 * // Generate tests for a backend directory
 * $ qa-autosuite generate ./src/backend
 * 
 * @example
 * // Display help information
 * $ qa-autosuite --help
 */

import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import { getBackendFiles } from './fileScanner.js';
import { generateUnitTest } from './watsonxClient.js';

/**
 * Commander.js program instance for CLI command configuration.
 * This object defines the CLI structure, commands, options, and actions.
 * 
 * @type {Command}
 * @constant
 */
const program = new Command();

/**
 * Configure the CLI program metadata.
 * Sets the program name, description, and version information
 * that will be displayed in help output.
 */
program
  .name('qa-autosuite')
  .description('CLI tool to scan backend directories and generate AI-powered test cases')
  .version('1.0.0');

/**
 * Register the 'generate' command for test generation.
 * 
 * This command scans a target directory for backend files (controllers, routes),
 * detects supported file patterns, and generates unit tests using IBM watsonx.ai.
 * 
 * The command performs the following operations:
 * 1. Scans the specified directory for backend files
 * 2. Validates that matching files were found
 * 3. Displays a list of detected files with colorized output
 * 4. Iterates through each file and generates tests using AI
 * 5. Creates a 'tests' subdirectory alongside each source file
 * 6. Writes generated test files with appropriate naming conventions
 * 
 * Supported file patterns:
 * - *Controller.java (Java Spring controllers)
 * - *Route.js (Node.js Express routes)
 * - *Routes.js (Node.js Express routes)
 * - *.controller.ts (TypeScript controllers)
 * 
 * @command generate
 * @param {string} directory - Path to the backend directory to scan (required argument)
 * 
 * @throws {Error} If the directory cannot be accessed or read
 * @throws {Error} If file system operations fail (mkdir, writeFile)
 * @throws {Error} If AI test generation fails (network, API, or model errors)
 * 
 * @example
 * // Generate tests for a Java Spring backend
 * $ qa-autosuite generate ./src/main/java/controllers
 * 
 * @example
 * // Generate tests for a Node.js Express backend
 * $ qa-autosuite generate ./backend/routes
 * 
 * @example
 * // Generate tests for a TypeScript backend
 * $ qa-autosuite generate ./src/controllers
 * 
 * @returns {Promise<void>} Resolves when all tests are generated successfully
 * 
 * @sideeffects
 * - Creates 'tests' directories in the file system
 * - Writes test files to disk
 * - Logs progress and results to console
 * - Exits process with code 1 on error
 */
program
  .command('generate')
  .description('Scan a target directory for backend controllers and route files')
  .argument('<directory>', 'Path to the backend directory to scan')
  .action(async (directory) => {
    // Display CLI banner with branding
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
      /**
       * Phase 1: File Discovery
       * Scan the target directory and retrieve all matching backend files.
       * 
       * @type {Array<{fileName: string, filePath: string, fileContent: string}>}
       */
      const files = getBackendFiles(directory);

      /**
       * Validate that at least one backend file was found.
       * If no files match the supported patterns, display a warning
       * with the list of supported patterns and exit gracefully.
       */
      if (files.length === 0) {
        console.log(
          chalk.hex('#FFA500')('⚠  No matching backend files found in the target directory.\n')
        );
        console.log(
          chalk.gray('  Supported patterns: *Controller.java, *Route.js, *Routes.js, *.controller.ts\n')
        );
        return;
      }

      /**
       * Display the list of detected files with formatted output.
       * Each file is numbered and displayed with its name and full path.
       */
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

      /**
       * Phase 2: AI Test Generation
       * Iterate through each detected file and generate unit tests
       * using IBM watsonx.ai Granite model.
       * 
       * For each file:
       * 1. Generate test code using AI
       * 2. Create a 'tests' directory alongside the source file
       * 3. Derive the test file name (e.g., UserController.java -> UserController.test.java)
       * 4. Write the generated test code to the test file
       * 5. Log the success and file path
       */
      for (const file of files) {
        console.log(
          chalk.magenta(`🤖 Generating tests for `) +
          chalk.white.bold(file.fileName) +
          chalk.gray('...')
        );

        /**
         * Call the watsonx AI service to generate unit test code.
         * 
         * @type {string} - The generated test code as a string
         */
        const testCode = await generateUnitTest(file.fileName, file.fileContent);

        /**
         * Build the tests/ directory path alongside the source file.
         * If the directory doesn't exist, create it recursively.
         * 
         * @type {string} - Absolute path to the source file's directory
         */
        const sourceDir = path.dirname(file.filePath);
        
        /**
         * @type {string} - Absolute path to the tests directory
         */
        const testsDir = path.join(sourceDir, 'tests');
        
        if (!fs.existsSync(testsDir)) {
          fs.mkdirSync(testsDir, { recursive: true });
        }

        /**
         * Derive the test file name by adding '.test' before the extension.
         * Examples:
         * - UserController.java -> UserController.test.java
         * - authRoute.js -> authRoute.test.js
         * - user.controller.ts -> user.controller.test.ts
         * 
         * @type {string} - File extension (e.g., '.java', '.js', '.ts')
         */
        const ext = path.extname(file.fileName);
        
        /**
         * @type {string} - Base file name without extension
         */
        const baseName = path.basename(file.fileName, ext);
        
        /**
         * @type {string} - Test file name with '.test' suffix
         */
        const testFileName = `${baseName}.test${ext}`;
        
        /**
         * @type {string} - Full path to the test file
         */
        const testFilePath = path.join(testsDir, testFileName);

        /**
         * Write the generated test code to the file system.
         * Uses UTF-8 encoding to ensure proper character handling.
         */
        fs.writeFileSync(testFilePath, testCode, 'utf-8');

        console.log(
          chalk.green(`   ✔ Saved → `) +
          chalk.gray(testFilePath) +
          '\n'
        );
      }

      /**
       * Display completion summary with total count of generated test files.
       */
      console.log(
        chalk.cyan('━'.repeat(50))
      );
      console.log(
        chalk.green.bold(`  ✔ All done! ${files.length} test file(s) generated.\n`)
      );
    } catch (err) {
      /**
       * Global error handler for the generate command.
       * Catches and logs any errors that occur during:
       * - Directory scanning
       * - File reading
       * - AI test generation
       * - File system operations
       * 
       * Displays a formatted error message and exits with code 1.
       * 
       * @type {Error} err - The caught error object
       */
      console.error(
        chalk.red.bold('✖  Error: ') + chalk.red(err.message) + '\n'
      );
      process.exit(1);
    }
  });

/**
 * Parse command-line arguments and execute the appropriate command.
 * This must be called after all commands are registered.
 * 
 * @param {string[]} process.argv - Command-line arguments from Node.js
 */
program.parse(process.argv);

// Made with Bob
