import fs from 'fs';
import path from 'path';

/**
 * Supported backend file patterns for scan detection.
 * Covers Spring Boot controllers, MERN stack routes, and Python services.
 */
const BACKEND_FILE_PATTERNS = [
  /Controller\.java$/,
  /Route\.js$/,
  /Routes\.js$/,
  /\.controller\.ts$/,
  /_service\.py$/,
];

/**
 * Recursively walks a directory tree and collects all file paths.
 * @param {string} dirPath - Absolute or relative directory path to scan.
 * @returns {string[]} Array of absolute file paths found under dirPath.
 */
function walkDirectory(dirPath) {
  let results = [];

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      results = results.concat(walkDirectory(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }

  return results;
}

/**
 * Scans a directory and returns only file paths matching known backend patterns.
 * @param {string} dirPath - Directory to scan.
 * @returns {string[]} Filtered array of matching file paths.
 * @throws Will throw a descriptive error if the directory is invalid.
 */
export function scanDirectory(dirPath) {
  const resolvedPath = path.resolve(dirPath);

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Directory not found: "${resolvedPath}"`);
  }

  const stat = fs.statSync(resolvedPath);
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: "${resolvedPath}"`);
  }

  const allFiles = walkDirectory(resolvedPath);

  return allFiles.filter((filePath) =>
    BACKEND_FILE_PATTERNS.some((pattern) => pattern.test(filePath))
  );
}

/**
 * Reads the filtered backend files and returns structured metadata.
 * @param {string} dirPath - Directory to scan.
 * @returns {{ fileName: string, filePath: string, fileContent: string }[]}
 */
export function getBackendFiles(dirPath) {
  const matchedPaths = scanDirectory(dirPath);

  return matchedPaths.map((filePath) => {
    const fileContent = fs.readFileSync(filePath, 'utf-8');
    return {
      fileName: path.basename(filePath),
      filePath: path.resolve(filePath),
      fileContent,
    };
  });
}
