import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const messages = {
  he: JSON.parse(readFileSync(join(__dirname, 'he.json'), 'utf-8')),
  en: JSON.parse(readFileSync(join(__dirname, 'en.json'), 'utf-8'))
};

export function getMessage(lang, key, params = {}) {
  const languageMessages = messages[lang] || messages['he'];
  
  let message = languageMessages[key];
  
  if (!message) {
    console.warn(`⚠️  Missing translation for key: ${key} in language: ${lang}`);
    return `[Missing: ${key}]`;
  }

  Object.keys(params).forEach(param => {
    message = message.replace(new RegExp(`\\{${param}\\}`, 'g'), params[param]);
  });

  return message;
}

export function getSupportedLanguages() {
  return Object.keys(messages);
}

export function hasMessage(lang, key) {
  const languageMessages = messages[lang];
  return languageMessages && languageMessages[key] !== undefined;
}

export default {
  getMessage,
  getSupportedLanguages,
  hasMessage
};

