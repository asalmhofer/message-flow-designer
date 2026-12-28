// ES module compatibility for callers using named speeds.
import './motion.js';
export const durationForSpeed=globalThis.MessageFlowMotion.durationForAnimationSpeed;
export function nextPhase(phase){
  if(phase === 'transfer') return 'arrived';
  if(phase === 'arrived') return 'processing';
  return 'transfer';
}
