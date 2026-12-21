import { aiAvailable, aiSignals, runGemini } from '@/lib/ai/gemini';
import { inspectLanding, landingSignals, pageFingerprintFromLanding } from '@/lib/analyzers/landing';
import { followRedirects, redirectSignals } from '@/lib/analyzers/redirect';
import { runAnalysis } from './analysis';
export { matchBrandByNameOrAlias } from './analysis';

const services = { aiAvailable, aiSignals, runGemini, inspectLanding, landingSignals, pageFingerprintFromLanding, followRedirects, redirectSignals };

export function analyze(req: Parameters<typeof runAnalysis>[1], deps?: Parameters<typeof runAnalysis>[2]) {
  return runAnalysis(services, req, deps);
}
