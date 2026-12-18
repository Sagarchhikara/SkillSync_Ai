/**
 * Downloads the MiniLM embedding model at build time, so the server
 * starts from the local cache instead of fetching it from Hugging Face
 * on every cold start. Render keeps node_modules (where the cache lives)
 * from build to runtime.
 */
const { pipeline, env } = require('@xenova/transformers');

(async () => {
    console.log(`[MODEL] Cache directory: ${env.cacheDir}`);
    const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        quantized: true,
    });
    const output = await extractor(['javascript'], { pooling: 'mean', normalize: true });
    console.log(`[MODEL] Model cached, embedding size ${output.data.length}.`);
})().catch((error) => {
    console.error('[MODEL] Download failed:', error);
    process.exit(1);
});
