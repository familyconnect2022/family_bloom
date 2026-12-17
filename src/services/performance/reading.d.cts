type ReadingPass={openMs:number;firstImageMs:number|null;readyAtEntry:number;visible:number};
type ArticleKey={articleId:string;articleRevision:number};
export const reading:{
 report():{manual:ReadingPass[];automatic:ReadingPass[]}|null;
 start(auto?:boolean):void;stop(reason?:string):void;reset():void;requested():boolean;prepare():void;
 snapshot():string;subscribe(fn:()=>void):()=>void;
 begin(a:ArticleKey,auto?:boolean):void;
 mount(load:object,a:ArticleKey,photos:{mediaId:string}[]):undefined|(()=>void);
 owner(load:object):undefined|{watch(index:number,observe:(notify:(visible:boolean)=>void)=>()=>void):undefined|(()=>void);loaded(index:number):void;viewer(index:number):void};
};
