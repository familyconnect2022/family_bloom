export function assertCommentReplay(existing:unknown,uid:string,text:string):void;
export function isDefiniteCommentFailure(error:unknown):boolean;
export function acquireCommentFlight(active:Set<string>,id:string):boolean;
export function commentQueryParameters(postId:string,pageSize:number,includeMetadataChanges:boolean,authorizationScope?:string):readonly (string|number|boolean)[];
export type CommentSnapshot<T>={rows:T[];confirmed:boolean};
export function commentSnapshot<T>(rows:T[],metadata:{fromCache:boolean;hasPendingWrites:boolean}|null|undefined):CommentSnapshot<T>;
export function deliverCommentSnapshot<T>(snapshot:CommentSnapshot<T>,onData:(rows:T[])=>void,onConfirmed?:(rows:T[])=>void):void;
