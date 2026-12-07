import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { discardPreparedMedia, prepareNativeImage } from '../../../services/media/adaptive/nativeMedia';
import { imageIssue } from '../../../services/media/adaptive/imageErrors';

type Send = (index: number, total: number, mime: string, data: string, error: string) => void;
export type PickerFailure = { index: number; code: string; message: string };

export async function chooseEditorImages(
  send: Send,
  active: () => boolean,
  onSelected: (count: number) => void,
  report: (failures: PickerFailure[]) => void,
  signal: AbortSignal,
  comment: boolean,
) {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 20, quality: 1,
  });
  if (!active() || signal.aborted) return;
  if (result.canceled) {
    send(0, 0, '', '', 'CANCELLED');
    return;
  }

  const assets = result.assets.slice(0, 20);
  if (!assets.length) {
    send(0, 0, '', '', '');
    return;
  }
  const failures: PickerFailure[] = [];
  const ready: Array<{ uri: string; mime: string; index: number }> = [];
  const started=performance.now();
  onSelected(assets.length);
  try {
    for (const [index, asset] of assets.entries()) {
      if (!active() || signal.aborted) return;
      try {
        const timings: Record<string,number>={};
        const onTiming=__DEV__?(phase:string,ms:number)=>{timings[phase]=(timings[phase]??0)+ms;}:undefined;
        const image = await prepareNativeImage(asset.uri, comment ? 'comment' : undefined, { signal,onTiming });
        if(__DEV__)console.info('[BloomMediaTiming]',{index:index+1,...timings});
        ready.push({ uri: image.uri, mime: image.fingerprint.format, index: index + 1 });
      } catch (error) {
        if (!active() || signal.aborted) return;
        failures.push({ ...imageIssue(error), index: index + 1 });
      }
    }
    if (!active() || signal.aborted) return;
    if (failures.length) report(failures);
    if (!ready.length) send(0, 0, '', '', '');
    for (const [index, image] of ready.entries()) {
      if (!active() || signal.aborted) return;
      const readStarted=performance.now();
      const data = await new File(image.uri).base64();
      if(__DEV__)console.info('[BloomMediaTiming]',{index:image.index,previewTransferReadMs:performance.now()-readStarted});
      if (!active() || signal.aborted) return;
      if (!data || data.length > 2796204) {
        report([{ ...imageIssue(undefined, 'IMAGE_PREVIEW_FAILED'), index: image.index }]);
        send(0, 0, '', '', 'PICK_FAILED');
        return;
      }
      send(index, ready.length, image.mime, data, '');
      if(__DEV__)console.info('[BloomMediaTiming]',{index:image.index,bridgeScheduledMs:performance.now()-started});
    }
  } finally {
    for (const file of ready) await discardPreparedMedia(file.uri);
  }
}
