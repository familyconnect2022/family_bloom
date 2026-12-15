export type CommentIntent={id:string;text:string;createdAt:number};
export type CommentOutboxRecord={schema:1;scope:string;rows:CommentIntent[]};
export type CommentOutboxStore={read:(key:string)=>Promise<unknown|null>;update:(key:string,change:(old:unknown|null)=>CommentOutboxRecord|null|unknown)=>Promise<void>};
export function createCommentOutbox(store:CommentOutboxStore,scope:{uid:string;familyId:string;postId:string}):{restore:()=>Promise<CommentIntent[]>;stage:(input:CommentIntent)=>Promise<CommentIntent>;settle:(input:CommentIntent)=>Promise<boolean>;reconcileConfirmed:(comments:readonly {id:string;postId:string;authorUid:string;text:string}[])=>Promise<string[]>};

export function dispatchCommentIntent(outbox:ReturnType<typeof createCommentOutbox>,intent:CommentIntent,send:()=>Promise<unknown>,isCurrent:()=>boolean):Promise<{status:'deferred'}|{status:'acked';cleanupPending:boolean}>;
