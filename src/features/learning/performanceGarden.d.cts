export type PerformanceRow={n:number;title:string;formula:'chemistry'|'physics'|'math'|null;albumSize:number;graph:boolean;categoryId:string;categoryTitle:string;draftId:string;published:boolean;articleId:string;coverMediaId:string|null};
export const angles:readonly string[];
export function createPerformanceRows(count:100|150|200,categoryGroups:readonly {children:readonly {id:string;title:string}[]}[]):PerformanceRow[];
