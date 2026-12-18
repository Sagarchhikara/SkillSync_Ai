/**
 * Seeds the demo jobs only when the jobs table is empty.
 * Safe to run on every deploy (Render runs it in the build command).
 */
const { prisma } = require('../config/database');
const jobRepository = require('../repositories/jobRepository');
const { dummyJobs } = require('./seedJobs');

async function main() {
    const count = await prisma.job.count();
    if (count > 0) {
        console.log(`[SEED] ${count} jobs already in the database, skipping seed.`);
        return;
    }
    const result = await jobRepository.createMany(dummyJobs);
    console.log(`[SEED] Created ${result.count} demo jobs.`);
}

main()
    .catch((error) => {
        console.error('[SEED] Failed to seed jobs:', error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
