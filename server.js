#!/usr/bin/env node

/**
 * QA-AutoSuite Express Server
 * 
 * This lightweight Express.js server exposes the test generation engine
 * as a REST API that can be integrated with IBM watsonx Orchestrate
 * and deployed as an AI agent in Microsoft Teams.
 * 
 * The server implements the OpenAPI 3.0.0 specification defined in openapi.json
 * and provides a single POST endpoint /generate-test that accepts file path
 * and content, then returns AI-generated test code using IBM watsonx.ai.
 */

import express from 'express';
import dotenv from 'dotenv';
import { generateUnitTest } from './watsonxClient.js';

// Load environment variables
dotenv.config();

// Initialize Express application
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse JSON request bodies
app.use(express.json({ limit: '10mb' }));

// Middleware to add CORS headers for cross-origin requests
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

// Middleware to log incoming requests
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.path}`);
  next();
});

/**
 * Health Check Endpoint
 * GET /health
 * 
 * Returns the health status of the API service.
 * Useful for monitoring and orchestration platforms.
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
 * POST /generate-test
 * 
 * Accepts a file path and file content in the request body,
 * generates comprehensive test cases using IBM watsonx.ai,
 * and returns the generated test code as a string.
 * 
 * Request Body:
 * {
 *   "filePath": "src/controllers/UserController.java",
 *   "fileContent": "public class UserController { ... }"
 * }
 * 
 * Response:
 * {
 *   "success": true,
 *   "filePath": "src/controllers/UserController.java",
 *   "generatedTest": "import org.junit.Test; ...",
 *   "timestamp": "2026-05-16T08:10:00.000Z"
 * }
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
 * GET /
 * 
 * Returns basic API information and links to documentation.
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
 * GET /openapi.json
 * 
 * Serves the OpenAPI 3.0.0 specification for this API.
 * This can be used by IBM watsonx Orchestrate and other tools
 * to understand and integrate with the API.
 */
app.get('/openapi.json', (req, res) => {
  res.sendFile('openapi.json', { root: '.' });
});

/**
 * 404 Handler
 * Catches all undefined routes and returns a helpful error message.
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
 * Catches any unhandled errors in the application.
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
 * Start the Express server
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
 * Graceful shutdown handler
 */
process.on('SIGINT', () => {
  console.log('\n\n🛑 Shutting down QA-AutoSuite server...');
  console.log('👋 Goodbye!\n');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n\n🛑 Shutting down QA-AutoSuite server...');
  console.log('👋 Goodbye!\n');
  process.exit(0);
});

// Made with Bob
