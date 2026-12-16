export interface RouteReadTicket {isCurrent():boolean;finish():boolean;}
export interface RouteReadOwner {open():void;close():void;isActive():boolean;begin(replace?:boolean):RouteReadTicket|null;}
export function createRouteReadOwner():RouteReadOwner;
