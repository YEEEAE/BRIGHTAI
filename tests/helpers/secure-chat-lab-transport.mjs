// Test-only provider boundary. The existing transport records only fixed metadata.
import './fake-groq-advanced.mjs';

const fixtureFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const response = await fixtureFetch(input, init);
  if (String(input) !== 'https://api.groq.com/openai/v1/chat/completions') return response;
  const body = await response.json();
  const result = JSON.parse(body.choices[0].message.content);
  if (typeof result.reply === 'string') {
    body.choices[0].message.content = JSON.stringify({ ...result, reply: `${result.reply} <b>SEO15OUTPUTCANARY</b>` });
  }
  return Response.json(body);
};
