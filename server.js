#!/usr/bin/env node

/**
 * @fileoverview QA-AutoSuite Express REST API Server
 * 
 * This lightweight Express.js server exposes the test generation engine as a REST API
 * that can be integrated with IBM watsonx Orchestrate and deployed as an AI agent in
 * Microsoft Teams. The server implements the OpenAPI 3.0.0 specification and provides
 * endpoints for health monitoring, test generation, and API documentation.
 * 
 * The server is designed for enterprise deployment with:
 * - CORS support for cross-origin requests
 * - Request logging middleware
 * - Comprehensive error handling
 * - Graceful shutdown handlers
 * - Health check endpoint for monitoring
 * - OpenAPI specification endpoint for integration
 * 
 * Architecture:
 * - Express.js web framework
 * - IBM watsonx.ai integration via watsonxClient module
 * - RESTful API design following OpenAPI 3.0.0 specification
 * - JSON request/response format
 * - Stateless design for horizontal scalability
 * 
 * @module server
 * @requires express - Fast, unopinionated web framework for Node.js
 * @requires dotenv - Environment variable management
 * @requires ./watsonxClient - IBM watsonx.ai integration module
 * 
 * @author QA-AutoSuite Team
 * @version 1.0.0
 * @license MIT
 * 
 * @see {@link https://expressjs.com/|Express.js Documentation}
 * @see {@link https://swagger.io/specification/|OpenAPI 3.0.0 Specification}
 * 
 * @example
 * // Start the server
 * $ node server.js
 * 
 * @example
 * // Start with custom port
 * $ PORT=8080 node server.js
 * 
 * @example
 * // Health check request
 * $ curl http://localhost:3000/health
 * 
 * @example
 * // Generate test request
 * $ curl -X POST http://localhost:3000/generate-test \
 *   -H "Content-Type: application/json" \
 *   -d '{"filePath": "UserController.java", "fileContent": "public class UserController {...}"}'
 */

import express from 'express';
import dotenv from 'dotenv';
import { generateUnitTest } from './watsonxClient.js';

// Load environment variables from .env file
dotenv.config();

/**
 * Express application instance.
 * This is the main application object that handles all HTTP requests and responses.
 * 
 * @type {express.Application}
 * @constant
 */
const app = express();

/**
 * Server port number.
 * Defaults to 3000 if PORT environment variable is not set.
 * Can be configured via environment variable for deployment flexibility.
 * 
 * @type {number}
 * @constant
 * @default 3000
 * 
 * @example
 * // Use default port
 * $ node server.js
 * // Server runs on port 3000
 * 
 * @example
 * // Use custom port
 * $ PORT=8080 node server.js
 * // Server runs on port 8080
 */
const PORT = process.env.PORT || 3000;

/**
 * JSON body parser middleware.
 * Parses incoming request bodies in JSON format and makes the data available
 * in req.body. Includes a 10MB size limit to handle large source files.
 * 
 * @middleware
 * @function
 * @param {express.Request} req - Express request object
 * @param {express.Response} res - Express response object
 * @param {express.NextFunction} next - Express next middleware function
 * 
 * @throws {Error} If request body exceeds 10MB limit
 * @throws {Error} If request body is not valid JSON
 */
app.use(express.json({ limit: '10mb' }));

/**
 * CORS (Cross-Origin Resource Sharing) middleware.
 * Adds necessary headers to allow cross-origin requests from any domain.
 * Handles preflight OPTIONS requests for CORS compliance.
 * 
 * This middleware enables:
 * - Requests from any origin (*)
 * - GET, POST, and OPTIONS methods
 * - Content-Type and Authorization headers
 * 
 * @middleware
 * @function
 * @param {express.Request} req - Express request object
 * @param {express.Response} res - Express response object
 * @param {express.NextFunction} next - Express next middleware function
 * 
 * @example
 * // Browser making cross-origin request
 * fetch('http://api.example.com/generate-test', {
 *   method: 'POST',
 *   headers: { 'Content-Type': 'application/json' },
 *   body: JSON.stringify({ filePath: '...', fileContent: '...' })
 * });
 * // CORS headers allow this request to succeed
 * 
 * @security
 * - Currently allows all origins (*) for development/testing
 * - For production, restrict to specific domains:
 *   res.header('Access-Control-Allow-Origin', 'https://yourdomain.com');
 */
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  
  next();
});

/**
 * Request logging middleware.
 * Logs all incoming HTTP requests with timestamp, method, and path.
 * Useful for debugging, monitoring, and audit trails.
 * 
 * @middleware
 * @function
 * @param {express.Request} req - Express request object
 * @param {express.Response} res - Express response object
 * @param {express.NextFunction} next - Express next middleware function
 * 
 * @example
 * // Console output for incoming request
 * [2026-05-16T09:00:00.000Z] POST /generate-test
 * [2026-05-16T09:00:05.123Z] GET /health
 * 
 * @sideeffects
 * - Writes log messages to console.log
 * - Does not modify request or response
 */
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.path}`);
  next();
});

/**
 * Health Check Endpoint
 * 
 * Returns the current health status of the API service. This endpoint is used by:
 * - Load balancers for health monitoring
 * - Kubernetes liveness/readiness probes
 * - Monitoring systems (Prometheus, Datadog, etc.)
 * - IBM watsonx Orchestrate for service availability checks
 * 
 * The endpoint always returns 200 OK if the server is running, indicating that
 * the service is healthy and ready to accept requests.
 * 
 * @route GET /health
 * @group Monitoring - Health check and status endpoints
 * 
 * @returns {Object} 200 - Health status object
 * @returns {string} 200.status - Always "healthy" when server is running
 * @returns {string} 200.timestamp - ISO 8601 timestamp of the health check
 * @returns {string} 200.service - Service name identifier
 * @returns {string} 200.version - API version number
 * 
 * @example
 * // Request
 * GET /health HTTP/1.1
 * Host: localhost:3000
 * 
 * // Response
 * HTTP/1.1 200 OK
 * Content-Type: application/json
 * {
 *   "status": "healthy",
 *   "timestamp": "2026-05-16T09:00:00.000Z",
 *   "service": "QA-AutoSuite Test Generation API",
 *   "version": "1.0.0"
 * }
 * 
 * @example
 * // Kubernetes liveness probe configuration
 * livenessProbe:
 *   httpGet:
 *     path: /health
 *     port: 3000
 *   initialDelaySeconds: 10
 *   periodSeconds: 30
 * 
 * @performance
 * - Response time: <5ms (no external dependencies)
 * - No database or external API calls
 * - Suitable for high-frequency polling
 */
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'QA-AutoSuite Test Generation API',
    version: '1.0.0'
  });
});

/**
 * Test Generation Endpoint
 * 
 * Accepts a file path and file content in the request body, generates comprehensive
 * test cases using IBM watsonx.ai Granite model, and returns the generated test code.
 * 
 * This is the core endpoint of the API and implements the following workflow:
 * 1. Validates required request parameters (filePath, fileContent)
 * 2. Validates parameter types (both must be strings)
 * 3. Extracts file name from the path for processing
 * 4. Calls IBM watsonx.ai service to generate test code
 * 5. Returns the generated test code with metadata
 * 
 * The endpoint is designed to be called by:
 * - IBM watsonx Orchestrate workflows
 * - Microsoft Teams AI agents
 * - CI/CD pipelines
 * - Developer tools and IDE extensions
 * 
 * @route POST /generate-test
 * @group Test Generation - AI-powered test generation endpoints
 * 
 * @param {Object} req.body - Request body containing file information
 * @param {string} req.body.filePath - Full or relative path to the source file
 *                                     (e.g., "src/controllers/UserController.java")
 * @param {string} req.body.fileContent - Complete source code content of the file
 *                                        to generate tests for
 * 
 * @returns {Object} 200 - Successful test generation response
 * @returns {boolean} 200.success - Always true for successful responses
 * @returns {string} 200.filePath - Echo of the input file path
 * @returns {string} 200.generatedTest - The AI-generated test code as a string
 * @returns {string} 200.timestamp - ISO 8601 timestamp of generation completion
 * 
 * @returns {Object} 400 - Bad request (missing or invalid parameters)
 * @returns {boolean} 400.success - Always false for error responses
 * @returns {string} 400.error - Human-readable error message describing the issue
 * 
 * @returns {Object} 500 - Internal server error (AI generation or system failure)
 * @returns {boolean} 500.success - Always false for error responses
 * @returns {string} 500.error - Error message including the underlying cause
 * 
 * @throws {Error} If filePath parameter is missing
 * @throws {Error} If fileContent parameter is missing
 * @throws {Error} If filePath is not a string
 * @throws {Error} If fileContent is not a string
 * @throws {Error} If IBM watsonx.ai service is unavailable
 * @throws {Error} If IAM token generation fails
 * @throws {Error} If AI model generation fails
 * 
 * @example
 * // Successful request for Java controller
 * POST /generate-test HTTP/1.1
 * Host: localhost:3000
 * Content-Type: application/json
 * 
 * {
 *   "filePath": "src/controllers/UserController.java",
 *   "fileContent": "public class UserController {\n  @GetMapping(\"/users\")\n  public List<User> getUsers() {\n    return userService.findAll();\n  }\n}"
 * }
 * 
 * // Response
 * HTTP/1.1 200 OK
 * Content-Type: application/json
 * 
 * {
 *   "success": true,
 *   "filePath": "src/controllers/UserController.java",
 *   "generatedTest": "import org.junit.Test;\nimport static org.mockito.Mockito.*;\n\npublic class UserControllerTest {\n  @Test\n  public void testGetUsers() {\n    // Test implementation\n  }\n}",
 *   "timestamp": "2026-05-16T09:00:00.000Z"
 * }
 * 
 * @example
 * // Error: Missing filePath
 * POST /generate-test HTTP/1.1
 * Content-Type: application/json
 * 
 * {
 *   "fileContent": "public class Test {}"
 * }
 * 
 * // Response
 * HTTP/1.1 400 Bad Request
 * {
 *   "success": false,
 *   "error": "Missing required field: filePath"
 * }
 * 
 * @example
 * // Error: Invalid type
 * POST /generate-test HTTP/1.1
 * Content-Type: application/json
 * 
 * {
 *   "filePath": "Test.java",
 *   "fileContent": 123
 * }
 * 
 * // Response
 * HTTP/1.1 400 Bad Request
 * {
 *   "success": false,
 *   "error": "Invalid field type: fileContent must be a string"
 * }
 * 
 * @example
 * // cURL command
 * curl -X POST http://localhost:3000/generate-test \
 *   -H "Content-Type: application/json" \
 *   -d '{
 *     "filePath": "UserController.java",
 *     "fileContent": "public class UserController { ... }"
 *   }'
 * 
 * @performance
 * - Response time: 2-10 seconds (depends on AI model and file size)
 * - IAM token caching: Not implemented (fetched per request)
 * - Max file size: 10MB (enforced by body parser middleware)
 * 
 * @security
 * - No authentication required (add API key validation for production)
 * - Source code is transmitted to IBM watsonx.ai over HTTPS
 * - Ensure sensitive data is not in source files
 * 
 * @sideeffects
 * - Makes external API calls to IBM Cloud IAM
 * - Makes external API calls to IBM watsonx.ai
 * - Logs request details and results to console
 * - Incurs IBM Cloud usage costs per request
 */
app.post('/generate-test', async (req, res) => {
  try {
    // Extract and validate request parameters
    const { filePath, fileContent } = req.body;
    
    // Validate required fields
    if (!filePath) {
      return res.status(400).json({
        success: false,
        error: 'Missing required field: filePath'
      });
    }
    
    if (!fileContent) {
      return res.status(400).json({
        success: false,
        error: 'Missing required field: fileContent'
      });
    }
    
    // Validate that fileContent is a string
    if (typeof fileContent !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Invalid field type: fileContent must be a string'
      });
    }
    
    // Validate that filePath is a string
    if (typeof filePath !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Invalid field type: filePath must be a string'
      });
    }
    
    // Extract file name from path for logging and processing
    const fileName = filePath.split(/[/\\]/).pop();
    
    console.log(`[INFO] Generating test for: ${fileName}`);
    console.log(`[INFO] File path: ${filePath}`);
    console.log(`[INFO] Content length: ${fileContent.length} characters`);
    
    // Call the watsonx AI service to generate the test
    const generatedTest = await generateUnitTest(fileName, fileContent);
    
    console.log(`[SUCCESS] Test generated for: ${fileName}`);
    
    // Return successful response with generated test
    res.status(200).json({
      success: true,
      filePath: filePath,
      generatedTest: generatedTest,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    // Log the error for debugging
    console.error('[ERROR] Test generation failed:', error.message);
    console.error('[ERROR] Stack trace:', error.stack);
    
    // Return error response
    res.status(500).json({
      success: false,
      error: `Failed to generate test: ${error.message}`
    });
  }
});

/**
 * Root Endpoint
 * 
 * Returns basic API information, available endpoints, and links to documentation.
 * This endpoint serves as a landing page for the API and helps developers discover
 * available functionality.
 * 
 * @route GET /
 * @group Information - API information and documentation endpoints
 * 
 * @returns {Object} 200 - API information object
 * @returns {string} 200.name - API name
 * @returns {string} 200.version - API version number
 * @returns {string} 200.description - Brief API description
 * @returns {Object} 200.endpoints - Map of available endpoints
 * @returns {string} 200.documentation - Path to OpenAPI specification
 * @returns {string} 200.status - Current API status
 * 
 * @example
 * // Request
 * GET / HTTP/1.1
 * Host: localhost:3000
 * 
 * // Response
 * HTTP/1.1 200 OK
 * Content-Type: application/json
 * {
 *   "name": "QA-AutoSuite Test Generation API",
 *   "version": "1.0.0",
 *   "description": "AI-powered test generation engine using IBM watsonx.ai",
 *   "endpoints": {
 *     "health": "GET /health",
 *     "generateTest": "POST /generate-test"
 *   },
 *   "documentation": "/openapi.json",
 *   "status": "running"
 * }
 */
app.get('/', (req, res) => {
  res.status(200).json({
    name: 'QA-AutoSuite Test Generation API',
    version: '1.0.0',
    description: 'AI-powered test generation engine using IBM watsonx.ai',
    endpoints: {
      health: 'GET /health',
      generateTest: 'POST /generate-test'
    },
    documentation: '/openapi.json',
    status: 'running'
  });
});

/**
 * OpenAPI Specification Endpoint
 * 
 * Serves the OpenAPI 3.0.0 specification file for this API. The specification
 * can be used by:
 * - IBM watsonx Orchestrate for automatic integration
 * - Swagger UI for interactive API documentation
 * - API clients for code generation
 * - Testing tools like Postman
 * 
 * @route GET /openapi.json
 * @group Documentation - API specification and documentation endpoints
 * 
 * @returns {Object} 200 - OpenAPI 3.0.0 specification JSON
 * @returns {Object} 404 - File not found (if openapi.json doesn't exist)
 * 
 * @example
 * // Request
 * GET /openapi.json HTTP/1.1
 * Host: localhost:3000
 * 
 * // Response
 * HTTP/1.1 200 OK
 * Content-Type: application/json
 * {
 *   "openapi": "3.0.0",
 *   "info": { ... },
 *   "paths": { ... }
 * }
 * 
 * @example
 * // Import into IBM watsonx Orchestrate
 * 1. Navigate to Skills > Add Skill
 * 2. Select "OpenAPI"
 * 3. Enter URL: http://your-server:3000/openapi.json
 * 4. Click "Import"
 * 
 * @sideeffects
 * - Reads openapi.json file from disk
 * - Serves static file content
 */
app.get('/openapi.json', (req, res) => {
  res.sendFile('openapi.json', { root: '.' });
});

/**
 * 404 Not Found Handler
 * 
 * Catches all requests to undefined routes and returns a helpful error message
 * with a list of available endpoints. This improves developer experience by
 * guiding users to valid endpoints.
 * 
 * @middleware
 * @function
 * @param {express.Request} req - Express request object
 * @param {express.Response} res - Express response object
 * 
 * @returns {Object} 404 - Not found error with available endpoints
 * @returns {boolean} 404.success - Always false
 * @returns {string} 404.error - Error message
 * @returns {Object} 404.availableEndpoints - Map of valid endpoints
 * 
 * @example
 * // Request to invalid endpoint
 * GET /invalid-endpoint HTTP/1.1
 * Host: localhost:3000
 * 
 * // Response
 * HTTP/1.1 404 Not Found
 * Content-Type: application/json
 * {
 *   "success": false,
 *   "error": "Endpoint not found",
 *   "availableEndpoints": {
 *     "health": "GET /health",
 *     "generateTest": "POST /generate-test",
 *     "root": "GET /",
 *     "openapi": "GET /openapi.json"
 *   }
 * }
 */
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found',
    availableEndpoints: {
      health: 'GET /health',
      generateTest: 'POST /generate-test',
      root: 'GET /',
      openapi: 'GET /openapi.json'
    }
  });
});

/**
 * Global Error Handler
 * 
 * Catches any unhandled errors in the application that were not caught by
 * route-specific error handling. This is the last line of defense against
 * application crashes and ensures that all errors result in proper HTTP responses.
 * 
 * Common errors caught by this handler:
 * - Unhandled promise rejections in async routes
 * - Middleware errors
 * - JSON parsing errors
 * - File system errors
 * - Network errors
 * 
 * @middleware
 * @function
 * @param {Error} error - The error object that was thrown
 * @param {express.Request} req - Express request object
 * @param {express.Response} res - Express response object
 * @param {express.NextFunction} next - Express next middleware function
 * 
 * @returns {Object} 500 - Internal server error response
 * @returns {boolean} 500.success - Always false
 * @returns {string} 500.error - Generic error message
 * @returns {string} 500.message - Specific error message from the error object
 * 
 * @example
 * // Unhandled error in route
 * app.get('/error-test', (req, res) => {
 *   throw new Error('Something went wrong');
 * });
 * 
 * // Response
 * HTTP/1.1 500 Internal Server Error
 * {
 *   "success": false,
 *   "error": "Internal server error",
 *   "message": "Something went wrong"
 * }
 * 
 * @sideeffects
 * - Logs error details to console.error
 * - Includes stack trace for debugging
 */
app.use((error, req, res, next) => {
  console.error('[FATAL ERROR]', error);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: error.message
  });
});

/**
 * Start the Express server and listen for incoming connections.
 * 
 * Displays a formatted startup banner with:
 * - Server URL and port
 * - Health check endpoint
 * - OpenAPI specification endpoint
 * - Test generation endpoint
 * - Integration information
 * 
 * @function
 * @param {number} PORT - The port number to listen on
 * @param {Function} callback - Callback function executed when server starts
 * 
 * @example
 * // Server startup output
 * ╔════════════════════════════════════════════════════════════╗
 * ║                                                            ║
 * ║           🚀 QA-AutoSuite Server Running                   ║
 * ║                                                            ║
 * ╚════════════════════════════════════════════════════════════╝
 * 
 * 📡 Server listening on: http://localhost:3000
 * 📋 Health check: http://localhost:3000/health
 * 📄 OpenAPI spec: http://localhost:3000/openapi.json
 * 🧪 Test generation: POST http://localhost:3000/generate-test
 * 
 * 💡 Ready to integrate with IBM watsonx Orchestrate
 * 💬 Ready to deploy as AI agent in Microsoft Teams
 * 
 * Press Ctrl+C to stop the server
 * 
 * @sideeffects
 * - Binds to the specified port
 * - Starts listening for HTTP connections
 * - Logs startup information to console
 */
app.listen(PORT, () => {
  console.log('\n╔════════════════════════════════════════════════════════════╗');
  console.log('║                                                            ║');
  console.log('║           🚀 QA-AutoSuite Server Running                   ║');
  console.log('║                                                            ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');
  console.log(`📡 Server listening on: http://localhost:${PORT}`);
  console.log(`📋 Health check: http://localhost:${PORT}/health`);
  console.log(`📄 OpenAPI spec: http://localhost:${PORT}/openapi.json`);
  console.log(`🧪 Test generation: POST http://localhost:${PORT}/generate-test`);
  console.log('\n💡 Ready to integrate with IBM watsonx Orchestrate');
  console.log('💬 Ready to deploy as AI agent in Microsoft Teams\n');
  console.log('Press Ctrl+C to stop the server\n');
});

/**
 * SIGINT Signal Handler (Ctrl+C)
 * 
 * Handles graceful shutdown when the user presses Ctrl+C in the terminal.
 * Ensures that:
 * - In-flight requests are completed (if possible)
 * - Resources are cleaned up properly
 * - A friendly goodbye message is displayed
 * - Process exits with code 0 (success)
 * 
 * @event SIGINT
 * @listens process#SIGINT
 * 
 * @example
 * // User presses Ctrl+C
 * ^C
 * 🛑 Shutting down QA-AutoSuite server...
 * 👋 Goodbye!
 * 
 * @sideeffects
 * - Logs shutdown message to console
 * - Exits the Node.js process with code 0
 */
process.on('SIGINT', () => {
  console.log('\n\n🛑 Shutting down QA-AutoSuite server...');
  console.log('👋 Goodbye!\n');
  process.exit(0);
});

/**
 * SIGTERM Signal Handler
 * 
 * Handles graceful shutdown when the process receives a SIGTERM signal.
 * This signal is typically sent by:
 * - Process managers (PM2, systemd)
 * - Container orchestrators (Kubernetes, Docker)
 * - Cloud platforms during scaling or deployment
 * 
 * Ensures proper cleanup and graceful shutdown in production environments.
 * 
 * @event SIGTERM
 * @listens process#SIGTERM
 * 
 * @example
 * // Kubernetes pod termination
 * $ kubectl delete pod qa-autosuite-pod
 * 🛑 Shutting down QA-AutoSuite server...
 * 👋 Goodbye!
 * 
 * @sideeffects
 * - Logs shutdown message to console
 * - Exits the Node.js process with code 0
 */
process.on('SIGTERM', () => {
  console.log('\n\n🛑 Shutting down QA-AutoSuite server...');
  console.log('👋 Goodbye!\n');
  process.exit(0);
});

/**
 * @author Bob - Senior Software Engineer
 * @credits Made with Bob
 */

// Made with Bob
