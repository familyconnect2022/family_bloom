import type {CanonicalStyle,SlotStyles} from './appearance-projection.mjs';
export type NativeAppearanceSession=Readonly<{id:string;mode:'light'|'dark';source:'bundled-public-default'}>;
type Selection={palette:string;mode:string};
export function openNativeAppearance(args?:{phase?:string;selection?:Selection;systemMode?:string}):NativeAppearanceSession|null;
export function resolveNativeAppearance(args:{phase:string;session:NativeAppearanceSession|null;cid:string;family:string;states?:string[];nativeSlots?:Record<string,unknown>}):{style:CanonicalStyle;slotStyles?:SlotStyles}|null;
