export type PollChoice='agree'|'disagree';
export type PollVoteToken={readonly id:string;readonly choice:PollChoice;readonly op:unknown};
export type PollVoteView={votes:Record<string,PollChoice>;busyIds:string[]};
export function createPollVoteDelivery(onChange:(view:PollVoteView)=>void):{
 snapshot:()=>PollVoteView;
 refresh:(visibleIds:readonly string[],readIds:readonly string[],load:(id:string)=>Promise<{choice:PollChoice|null;confirmed:boolean}>)=>void;
 begin:(id:string,choice:PollChoice)=>PollVoteToken|null;
 ack:(token:PollVoteToken)=>boolean;fail:(token:PollVoteToken,error:unknown)=>boolean;reset:()=>void;
};
