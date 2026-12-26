import { TextToSpeech } from '@capacitor-community/text-to-speech';

// Expose native Android TTS and browser speech through one stable interface.
window.UnyilTTS = {
  speak: (options) => TextToSpeech.speak(options),
  stop: () => TextToSpeech.stop(),
  getSupportedLanguages: () => TextToSpeech.getSupportedLanguages(),
  isLanguageSupported: (options) => TextToSpeech.isLanguageSupported(options),
};
