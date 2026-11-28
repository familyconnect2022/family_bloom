// In-memory invalidation only; scoped screens own all private content.
import {invalidateArticleCatalog} from './articleCatalogSession.cjs';
let revision=0;export const articleRefreshRevision=()=>revision;export function markArticlesChanged(){revision++;invalidateArticleCatalog();}
