import dotenv from 'dotenv';
dotenv.config();

/**
 * Fetches a short-lived IAM access token from IBM Cloud
 * using the API key stored in the environment.
 * @returns {Promise<string>} The IAM bearer access token.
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
 * Sends a backend file's content to IBM watsonx.ai Granite model
 * and returns AI-generated unit test code.
 * @param {string} fileName - Name of the source file.
 * @param {string} fileContent - Full source content of the file.
 * @returns {Promise<string>} Generated unit test code.
 */
export async function generateUnitTest(fileName, fileContent) {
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
    project_id: process.env.WATSONX_PROJECT_ID,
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