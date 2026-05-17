const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

/**
 * Fetches a short-lived IAM access token from IBM Cloud.
 * @returns {Promise<string>}
 */
async function getIamToken() {
  const config = vscode.workspace.getConfiguration('qaAutoSuite');
  const apiKey = config.get('ibmCloudApiKey') || process.env.IBM_CLOUD_API_KEY;

  if (!apiKey) {
    throw new Error(
      'IBM Cloud API key not found. Set it in Settings (qa-autosuite.ibmCloudApiKey) or in a .env file.'
    );
  }

  const response = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${apiKey}`,
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`IAM token request failed (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.access_token;
}

/**
 * Sends file content to IBM watsonx.ai and returns generated unit test code.
 * @param {string} fileName
 * @param {string} fileContent
 * @returns {Promise<string>}
 */
async function generateUnitTest(fileName, fileContent) {
  const config = vscode.workspace.getConfiguration('qaAutoSuite');
  const projectId = config.get('watsonxProjectId') || process.env.WATSONX_PROJECT_ID;

  if (!projectId) {
    throw new Error(
      'Watsonx Project ID not found. Set it in Settings (qa-autosuite.watsonxProjectId) or in a .env file.'
    );
  }

  if (fileContent.trim().length < 60) {
    return `// Skipped test generation for ${fileName}: File contains no significant logic or methods to test.`;
  }

  const token = await getIamToken();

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
    project_id: projectId,
  };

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

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`watsonx generation failed (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.results[0].generated_text;
}

/**
 * VS Code extension activation entry point.
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  // Robust .env discovery — searches multiple locations to handle
  // any workspace configuration (parent folder, project root, etc.)
  const dotenv = require('dotenv');
  const searchPaths = [];

  // 1. Check ALL workspace folders, not just the first
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (workspaceFolders) {
    for (const folder of workspaceFolders) {
      searchPaths.push(path.join(folder.uri.fsPath, '.env'));
      // Also check one level deep (e.g. Ibm Hackathon/QA-AutoSuite/.env)
      try {
        const children = fs.readdirSync(folder.uri.fsPath, { withFileTypes: true });
        for (const child of children) {
          if (child.isDirectory()) {
            searchPaths.push(path.join(folder.uri.fsPath, child.name, '.env'));
          }
        }
      } catch (_) { /* ignore permission errors */ }
    }
  }

  // 2. Check the extension's own install directory
  searchPaths.push(path.join(context.extensionPath, '.env'));

  // 3. Check __dirname as final fallback
  searchPaths.push(path.join(__dirname, '.env'));

  // Load the first .env that exists
  let envLoaded = false;
  for (const envPath of searchPaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
      console.log(`[QA-AutoSuite] Loaded .env from: ${envPath}`);
      envLoaded = true;
      break;
    }
  }

  if (!envLoaded) {
    console.warn('[QA-AutoSuite] No .env file found. Searched:', searchPaths);
  }

  const disposable = vscode.commands.registerCommand(
    'qa-autosuite.generateTest',
    async (uri) => {
      try {
        // Resolve the target file path
        let filePath;
        if (uri && uri.fsPath) {
          // Triggered from explorer context menu
          filePath = uri.fsPath;
        } else {
          // Triggered from editor context menu or command palette
          const editor = vscode.window.activeTextEditor;
          if (!editor) {
            vscode.window.showWarningMessage('QA-AutoSuite: No file is open or selected.');
            return;
          }
          filePath = editor.document.uri.fsPath;
        }

        const fileName = path.basename(filePath);
        const fileContent = fs.readFileSync(filePath, 'utf-8');

        // Notify user that generation has started
        vscode.window.showInformationMessage(
          `🤖 QA-AutoSuite: Generating tests for "${fileName}"...`
        );

        // Call watsonx AI
        const testCode = await generateUnitTest(fileName, fileContent);

        // Build output path: <source-dir>/tests/<BaseName>.test.<ext>
        const sourceDir = path.dirname(filePath);
        const testsDir = path.join(sourceDir, 'tests');
        if (!fs.existsSync(testsDir)) {
          fs.mkdirSync(testsDir, { recursive: true });
        }

        const ext = path.extname(fileName);
        const baseName = path.basename(fileName, ext);
        const testFileName = `${baseName}.test${ext}`;
        const testFilePath = path.join(testsDir, testFileName);

        fs.writeFileSync(testFilePath, testCode, 'utf-8');

        // Notify success and offer to open the generated file
        const action = await vscode.window.showInformationMessage(
          `✅ QA-AutoSuite: Test saved → ${testFileName}`,
          'Open Test File'
        );

        if (action === 'Open Test File') {
          const doc = await vscode.workspace.openTextDocument(testFilePath);
          await vscode.window.showTextDocument(doc);
        }
      } catch (err) {
        vscode.window.showErrorMessage(`❌ QA-AutoSuite Error: ${err.message}`);
      }
    }
  );

  context.subscriptions.push(disposable);
}

/**
 * VS Code extension deactivation hook.
 */
function deactivate() { }

module.exports = { activate, deactivate };
