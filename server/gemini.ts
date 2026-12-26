import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable the AI Assistant.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function runCodeAssistant(input: {
  prompt: string;
  action?: string;
  filePath?: string;
  fileContent?: string;
  language?: string;
}): Promise<{ text: string; model: string }> {
  const ai = getClient();
  const actionPrompts: Record<string, string> = {
    explain: 'Explain what this code does clearly and concisely, noting key functions and edge cases.',
    refactor: 'Suggest a cleaner, more maintainable refactor with concrete code examples.',
    bugs: 'Analyze this code for bugs, security issues, or subtle logic flaws and show fixes.',
    tests: 'Write clean, runnable unit tests covering normal cases and edge cases.',
    docs: 'Write concise technical documentation and docstrings for this code.',
    sql: 'Write clean, parameterized SQL for this request and briefly explain how it works.',
  };

  const directive = input.action ? actionPrompts[input.action] || '' : '';
  const contextBlock =
    input.fileContent && input.filePath
      ? `\n\nActive file (${input.filePath}${input.language ? `, ${input.language}` : ''}):\n\`\`\`${input.language || ''}\n${input.fileContent.slice(0, 12000)}\n\`\`\``
      : '';

  const fullInput = [directive, input.prompt.trim(), contextBlock].filter(Boolean).join('\n\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are the integrated engineering assistant inside Glyder, a unified developer workspace. Provide crisp, accurate, production-grade code guidance. Use Markdown code blocks with language tags. Never suggest running destructive commands without warning the developer.',
    input: fullInput,
    store: false,
  });

  const text = interaction.output_text?.trim() || 'No response returned by the model.';
  return { text, model: 'gemini-helium' };
}
