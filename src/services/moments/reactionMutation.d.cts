import type {MomentReaction} from '../../types/moments';
type MomentCounts=Record<MomentReaction,number>;
export function reactionPlan(counts:MomentCounts,before:MomentReaction|null,desired:MomentReaction|null):{changed:boolean;counts:MomentCounts};
