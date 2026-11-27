const GroqProvider = require('./groqProvider');
const GeminiProvider = require('./geminiProvider');
const OpenAIProvider = require('./openaiProvider');
const AnthropicProvider = require('./anthropicProvider');
const { buildPrompt } = require('./promptBuilder');
const { parseResponse } = require('./responseParser');

const PROVIDERS = {
    groq: GroqProvider,
    gemini: GeminiProvider,
    openai: OpenAIProvider,
    anthropic: AnthropicProvider,
};

// Default fallback order (after the primary provider)
const DEFAULT_ORDER = ['groq', 'gemini', 'openai', 'anthropic'];

class AIService {
    constructor() {
        const primary = (process.env.AI_PROVIDER || 'groq').toLowerCase();
        this.providerName = PROVIDERS[primary] ? primary : 'groq';

        // Optional override, e.g. AI_FALLBACK_PROVIDERS=gemini,openai
        const fallbackList = process.env.AI_FALLBACK_PROVIDERS
            ? process.env.AI_FALLBACK_PROVIDERS.split(',').map(s => s.trim().toLowerCase())
            : DEFAULT_ORDER;

        const order = [this.providerName, ...fallbackList.filter(n => n !== this.providerName)];

        this.chain = [];
        for (const name of order) {
            if (!PROVIDERS[name]) continue;
            const provider = new PROVIDERS[name]();
            // Primary is always kept (it may use its mock in dev); fallbacks need a real key
            if (name !== this.providerName && provider.isMock) continue;
            this.chain.push({ name, provider });
        }

        // Kept for backwards compatibility
        this.provider = this.chain[0].provider;

        console.log(`[AIService] Provider chain: ${this.chain.map(p => p.name.toUpperCase()).join(' -> ')}`);
    }

    /**
     * Generates resume suggestions based on resume and job details.
     * Tries each provider in the chain until one succeeds.
     * @param {object} promptData
     * @returns {Promise<object>} Suggestions JSON object
     */
    async getResumeSuggestions(promptData) {
        const prompt = buildPrompt(promptData);
        let lastError;

        for (const { name, provider } of this.chain) {
            try {
                const rawResponse = await provider.generateSuggestions(prompt);
                const parsed = parseResponse(rawResponse);
                if (name !== this.providerName) {
                    console.warn(`[AIService] Served by fallback provider: ${name.toUpperCase()}`);
                }
                return parsed;
            } catch (error) {
                lastError = error;
                console.error(`[AIService] Provider ${name.toUpperCase()} failed: ${error.message}. Trying next provider...`);
            }
        }

        throw lastError;
    }
}

// Export singleton instance
module.exports = new AIService();
