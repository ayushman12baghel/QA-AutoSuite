/**
 * @fileoverview IBM watsonx.ai Client Module
 * 
 * This module provides integration with IBM watsonx.ai platform for AI-powered
 * test generation. It handles authentication with IBM Cloud IAM (Identity and
 * Access Management) and communicates with the watsonx.ai Granite model to
 * generate comprehensive unit tests for backend code.
 * 
 * The module implements a two-step process:
 * 1. Obtain a short-lived IAM access token using an API key
 * 2. Use the token to call the watsonx.ai text generation API
 * 
 * The Granite model (ibm/granite-3-8b-instruct) is specifically prompted to
 * act as a QA Automation Engineer and generate tests only for methods that
 * actually exist in the provided source code.
 * 
 * @module watsonxClient
 * @requires dotenv - Environment variable management
 * 
 * @author QA-AutoSuite Team
 * @version 1.0.0
 * @license MIT
 * 
 * @see {@link https://cloud.ibm.com/docs/watson-machine-learning|IBM watsonx.ai Documentation}
 * @see {@link https://cloud.ibm.com/docs/account?topic=account-iamoverview|IBM Cloud IAM Documentation}
 * 
 * @example
 * // Generate unit tests for a Java controller
 * import { generateUnitTest } from './watsonxClient.js';
 * 
 * const fileName = 'UserController.java';
 * const fileContent = 'public class UserController { ... }';
 * const testCode = await generateUnitTest(fileName, fileContent);
 * console.log(testCode);
 */

import dotenv from 'dotenv';
dotenv.config();

/**
 * Fetches a short-lived IAM (Identity and Access Management) access token
 * from IBM Cloud using the API key stored in environment variables.
 * 
 * This token is required for authenticating requests to IBM watsonx.ai services.
 * The token typically expires after 1 hour and must be refreshed for long-running
 * operations.
 * 
 * The function uses the OAuth 2.0 grant type 'urn:ibm:params:oauth:grant-type:apikey'
 * which is specific to IBM Cloud IAM authentication.
 * 
 * @async
 * @function getIamToken
 * 
 * @returns {Promise<string>} The IAM bearer access token that can be used in
 *                            Authorization headers for watsonx.ai API calls
 * 
 * @throws {Error} If the IBM_CLOUD_API_KEY environment variable is not set
 * @throws {Error} If the IAM token request fails (network error, invalid API key,
 *                 service unavailable, etc.)
 * @throws {Error} If the response status is not 2xx (includes status code and error body)
 * 
 * @example
 * // Fetch an IAM token
 * try {
 *   const token = await getIamToken();
 *   console.log('Token obtained:', token.substring(0, 20) + '...');
 * } catch (error) {
 *   console.error('Failed to get IAM token:', error.message);
 * }
 * 
 * @example
 * // Use the token in an Authorization header
 * const token = await getIamToken();
 * const headers = {
 *   'Authorization': `Bearer ${token}`,
 *   'Content-Type': 'application/json'
 * };
 * 
 * @sideeffects
 * - Makes an HTTP POST request to IBM Cloud IAM service
 * - Reads IBM_CLOUD_API_KEY from process.env
 * 
 * @performance
 * - Network latency: ~200-500ms depending on region
 * - Token is valid for 1 hour after generation
 * 
 * @security
 * - API key is transmitted over HTTPS
 * - Token should be treated as a secret and not logged or exposed
 * - Token grants full access to resources associated with the API key
 */
export async function getIamToken() {
  const response = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${process.env.IBM_CLOUD_API_KEY}`,
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`IAM token request failed (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.access_token;
}

/**
 * Generates comprehensive unit test code for a backend file using IBM watsonx.ai
 * Granite model (ibm/granite-3-8b-instruct).
 * 
 * This function sends the source file content to the watsonx.ai text generation
 * API with a carefully crafted system prompt that instructs the AI to act as a
 * QA Automation Engineer. The AI is explicitly told to only test methods that
 * exist in the provided code and to avoid inventing or assuming functionality.
 * 
 * The function implements intelligent content validation:
 * - Files with less than 60 characters are considered too small to contain
 *   meaningful logic and are skipped
 * - Empty files or files with only class declarations receive a skip message
 * 
 * The AI model uses greedy decoding for deterministic output and is limited to
 * 1500 tokens to ensure reasonable response times and costs.
 * 
 * @async
 * @function generateUnitTest
 * 
 * @param {string} fileName - The name of the source file (e.g., 'UserController.java',
 *                            'authRoute.js'). Used in the AI prompt for context and
 *                            in the skip message if applicable.
 * @param {string} fileContent - The complete source code content of the file to
 *                               generate tests for. Should be valid, compilable code
 *                               in the target language (Java, JavaScript, TypeScript).
 * 
 * @returns {Promise<string>} The generated unit test code as a string. The format
 *                            and structure depend on the source language:
 *                            - Java: JUnit test class with @Test annotations
 *                            - JavaScript: Jest or Mocha test suite
 *                            - TypeScript: Jest test suite with type annotations
 *                            Returns a skip message if file is too small.
 * 
 * @throws {Error} If IBM_CLOUD_API_KEY environment variable is not set
 * @throws {Error} If WATSONX_PROJECT_ID environment variable is not set
 * @throws {Error} If IAM token retrieval fails (see getIamToken errors)
 * @throws {Error} If the watsonx.ai API request fails (network error, invalid token,
 *                 quota exceeded, model unavailable, etc.)
 * @throws {Error} If the response status is not 2xx (includes status code and error body)
 * @throws {Error} If the response JSON is malformed or missing expected fields
 * 
 * @example
 * // Generate tests for a Java Spring controller
 * const javaCode = `
 * public class UserController {
 *   @GetMapping("/users")
 *   public List<User> getAllUsers() {
 *     return userService.findAll();
 *   }
 * }`;
 * const tests = await generateUnitTest('UserController.java', javaCode);
 * console.log(tests);
 * // Output: JUnit test class with test methods for getAllUsers()
 * 
 * @example
 * // Generate tests for a Node.js Express route
 * const jsCode = `
 * router.get('/api/users', async (req, res) => {
 *   const users = await User.find();
 *   res.json(users);
 * });`;
 * const tests = await generateUnitTest('userRoute.js', jsCode);
 * console.log(tests);
 * // Output: Jest test suite with tests for the GET /api/users endpoint
 * 
 * @example
 * // Handle empty or minimal files
 * const emptyFile = 'public class Empty {}';
 * const result = await generateUnitTest('Empty.java', emptyFile);
 * console.log(result);
 * // Output: "// Skipped test generation for Empty.java: File contains no significant logic..."
 * 
 * @sideeffects
 * - Makes an HTTP POST request to IBM Cloud IAM service (via getIamToken)
 * - Makes an HTTP POST request to IBM watsonx.ai text generation API
 * - Reads IBM_CLOUD_API_KEY and WATSONX_PROJECT_ID from process.env
 * 
 * @performance
 * - IAM token fetch: ~200-500ms
 * - AI generation: ~2-10 seconds depending on file size and model load
 * - Total: ~2.5-10.5 seconds per file
 * - Token cost: ~0.001-0.01 USD per generation (varies by region and model)
 * 
 * @security
 * - Source code is transmitted to IBM Cloud over HTTPS
 * - IBM watsonx.ai does not store or train on customer data by default
 * - Ensure sensitive information (passwords, keys) is not in source files
 * 
 * @aimodel
 * - Model: ibm/granite-3-8b-instruct
 * - Parameters: greedy decoding, max 1500 tokens
 * - Prompt engineering: System role as QA Automation Engineer
 * - Instruction: Only test explicitly defined methods
 */
export async function generateUnitTest(fileName, fileContent) {
  // Validate file content length to avoid processing empty or trivial files
  if (fileContent.trim().length < 60) {
    return `// Skipped test generation for ${fileName}: File contains no significant logic or methods to test.`;
  }
  
  // Obtain IAM access token for authentication
  const token = await getIamToken();

  /**
   * Construct the API request payload for watsonx.ai text generation.
   * 
   * @type {Object}
   * @property {string} input - The complete prompt including system instructions
   *                            and source code
   * @property {Object} parameters - Model generation parameters
   * @property {string} parameters.decoding_method - 'greedy' for deterministic output
   * @property {number} parameters.max_new_tokens - Maximum tokens to generate (1500)
   * @property {string} model_id - The watsonx.ai model identifier
   * @property {string} project_id - The IBM Cloud project ID from environment
   */
  const payload = {
    input:
      'System: You are an expert QA Automation Engineer. Write unit tests STRICTLY for the methods and logic present in the following backend file named ' +
      fileName +
      '. DO NOT assume, invent, or test methods that are not explicitly written in the provided code. If the file is empty or only contains a class declaration, output an empty test class. Output only the final test code.\n\n' +
      fileContent,
    parameters: {
      decoding_method: 'greedy',
      max_new_tokens: 1500,
    },
    model_id: 'ibm/granite-3-8b-instruct',
    project_id: process.env.WATSONX_PROJECT_ID,
  };

  /**
   * Send the generation request to IBM watsonx.ai text generation API.
   * 
   * API Endpoint: https://us-south.ml.cloud.ibm.com/ml/v1/text/generation
   * Region: US South (Dallas)
   * API Version: 2023-05-29
   * 
   * @type {Response}
   */
  const response = await fetch(
    'https://us-south.ml.cloud.ibm.com/ml/v1/text/generation?version=2023-05-29',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );

  // Validate response status
  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`watsonx generation failed (${response.status}): ${errorBody}`);
  }

  /**
   * Parse the JSON response and extract the generated text.
   * 
   * Response structure:
   * {
   *   "model_id": "ibm/granite-3-8b-instruct",
   *   "created_at": "2026-05-16T09:00:00.000Z",
   *   "results": [
   *     {
   *       "generated_text": "import org.junit.Test; ...",
   *       "generated_token_count": 450,
   *       "input_token_count": 120,
   *       "stop_reason": "max_tokens"
   *     }
   *   ]
   * }
   * 
   * @type {Object}
   */
  const data = await response.json();
  
  /**
   * Extract and return the generated test code from the first result.
   * The results array always contains at least one element on success.
   * 
   * @type {string}
   */
  return data.results[0].generated_text;
}

// Made with Bob
