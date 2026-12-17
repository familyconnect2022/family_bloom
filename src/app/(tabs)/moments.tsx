import { BLOOM_ABSOLUTE_FILL } from "../../components/ui/bloomAbsoluteFill";
import { BloomScaledInput } from '../../components/ui/BloomScaledInput';
import { getBloomStatusBarStyle } from "../../constants/theme";
import { useBloomThemeRevision } from '../../theme/BloomThemeProvider';
import { createBloomStyles } from '../../theme/createBloomStyles';
import { useTabStartupTask } from "../../context/TabStartupContext";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Dimensions, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, type TextInput, type ViewToken, View, useWindowDimensions,  } from 'react-native';
import { BloomText as Text } from '../../components/ui/BloomText';
import { BloomKeyboardScreen } from "../../components/layout/BloomKeyboardScreen";
import { ScreenContainer } from "../../components/layout/ScreenContainer";
import { useMediaViewer } from "../../components/media/MediaViewerProvider";
import {discardRestoredImages} from "../../features/learning/familyDocument/momentDraftImages";
import {MomentDraftPanel,momentDraftEnabled} from "../../features/learning/familyDocument/MomentDraftPanel";
import {MomentFieldControl} from "../../features/learning/familyDocument/FamilyEditorScreen";
import { MomentCard } from "../../components/moments/MomentCard";
import { FamilyPersonMultiPicker } from "../../components/familyGraph/FamilyPersonMultiPicker";
import { PendingMomentCard } from "../../components/moments/PendingMomentCard";
import { BloomButton } from "../../components/ui/BloomButtonComponents";
import { BloomTextInput } from "../../components/ui/BloomInputComponents";
import { BloomFullScreenFlow } from "../../components/ui/BloomFullScreenFlow";
import { BloomHeroHeader } from "../../components/ui/BloomHeroHeader";
import { BloomRouteEntrance } from "../../motion/BloomMotion";
import { BLOOM_CARD_TITLE_SIZE, BLOOM_CARD_TITLE_LINE_HEIGHT } from "../../components/ui/BloomCardTypography";
import { BloomActionCard } from "../../components/ui/BloomActionCard";
import { StatusBar } from "expo-status-bar";
import { useBloomDialog } from "../../components/ui/BloomDialogProvider";
import {
  BloomCard,
  BloomEmptyState,
  BloomPill,
} from "../../components/ui/BloomPageComponents";
import { COLORS, SPACING } from "../../constants/theme";
import { useAuth } from "../../context/AuthContext";
import { useTabLiveEffect, useTabLiveState } from "../../context/TabRuntimeContext";
import { useMomentPublish, type PendingMoment } from "../../context/MomentPublishContext";
import { useFamilyMoments } from "../../hooks/moments/useFamilyMoments";
import { useFamilyMembers } from "../../hooks/family/useFamilyMembers";
import { useFamilyPersonDirectory } from "../../hooks/family/useFamilyPersonDirectory";
import { useFamilyPersonsByIds } from "../../hooks/family/useFamilyPersonsByIds";
import { momentsService } from "../../services/moments/momentsService";
import { useVerifiedFamilyQueryScope } from "../../context/FamilyRealtimeContext";
import { momentDeepLinkCache } from "../../services/moments/momentDeepLinkCache";
import { mediaService } from "../../services/media/mediaService";
import { subscribeSharedRealtime } from "../../services/realtime/sharedRealtimeRegistry";
import type { FamilyMember, MediaFile } from "../../types";
import type { MomentMedia, MomentPost } from "../../types/moments";
import { useBloomTaskToast } from "../../hooks/ui/useBloomTaskToast";
import {usePreparedMomentFiles} from "../../hooks/moments/usePreparedMomentFiles";
import {useMomentEdit} from "../../context/MomentEditContext";
import { useA3Theme } from '../../appearance3/useAppearance3';
import { useA3LegacyStyles } from '../../appearance3/compatReactiveStyles';


type FeedItem =
  | { kind: "pending"; key: string; item: PendingMoment }
  | { kind: "post"; key: string; item: MomentPost };

type LinkedPerson = { id: string; name: string };
type VisibilityListener = () => void;

type MomentVisibilityStore = {
  isVisible: (postId: string) => boolean;
  subscribe: (postId: string, listener: VisibilityListener) => () => void;
  replaceVisibleIds: (next: Set<string>) => void;
};

const createMomentVisibilityStore = (): MomentVisibilityStore => {
  let visibleIds = new Set<string>();
  const listeners = new Map<string, Set<VisibilityListener>>();

  return {
    isVisible: (postId) => visibleIds.has(postId),
    subscribe: (postId, listener) => {
      const bucket = listeners.get(postId) ?? new Set<VisibilityListener>();
      bucket.add(listener);
      listeners.set(postId, bucket);
      return () => {
        bucket.delete(listener);
        if (!bucket.size) listeners.delete(postId);
      };
    },
    replaceVisibleIds: (next) => {
      const changed = new Set<string>();
      visibleIds.forEach((id) => { if (!next.has(id)) changed.add(id); });
      next.forEach((id) => { if (!visibleIds.has(id)) changed.add(id); });
      visibleIds = next;
      changed.forEach((id) => listeners.get(id)?.forEach((listener) => listener()));
    },
  };
};

const useMomentVisibility = (store: MomentVisibilityStore, postId: string) => {
  const subscribe = useCallback((listener: VisibilityListener) => store.subscribe(postId, listener), [postId, store]);
  const getSnapshot = useCallback(() => store.isVisible(postId), [postId, store]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};

const EMPTY_LINKED_PERSONS: LinkedPerson[] = [];
const MOMENTS_MAINTAIN_VISIBLE = { minIndexForVisible: 0, autoscrollToTopThreshold: 72 } as const;
const FeedSeparator = memo(function FeedSeparator() {
  const __a3_styles = useA3LegacyStyles(styles);

   return <View style={__a3_styles.feedGap} />; });

const sameLinkedPersonList = (left: LinkedPerson[], right: LinkedPerson[]) =>
  left === right || (left.length === right.length && left.every((item, index) => item.id === right[index]?.id && item.name === right[index]?.name));

type MomentPostRowProps = {
  post: MomentPost;
  familyId: string;
  currentUid: string;
  currentName: string;
  currentAvatarUrl?: string;
  memberByUid: Map<string, FamilyMember>;
  canModerate: boolean;
  linkedPersons: LinkedPerson[];
  visibilityStore: MomentVisibilityStore;
  onCommentFocus: (input: TextInput | null) => void;
  onCommentScrollLockChange: (locked: boolean) => void;
  onEditRequest: (post: MomentPost) => void;
};

const MomentPostRow = memo(function MomentPostRow({
  post,
  familyId,
  currentUid,
  currentName,
  currentAvatarUrl,
  memberByUid,
  canModerate,
  linkedPersons,
  visibilityStore,
  onCommentFocus,
  onCommentScrollLockChange,
  onEditRequest,
}: MomentPostRowProps) {
  const __a3_styles = useA3LegacyStyles(styles);

  
  const visible = useMomentVisibility(visibilityStore, post.id);
  const screenFocused = useTabLiveState("moments");
  return (
    <View style={__a3_styles.feedItemInset}>
      <MomentCard
        post={post}
        familyId={familyId}
        currentUid={currentUid}
        currentName={currentName}
        currentAvatarUrl={currentAvatarUrl}
        onCommentFocus={onCommentFocus}
        onCommentScrollLockChange={onCommentScrollLockChange}
        memberByUid={memberByUid}
        realtimeEnabled={screenFocused && visible}
        canModerate={canModerate}
        linkedPersons={linkedPersons}
        onEditRequest={onEditRequest}
      />
    </View>
  );
}, (previous, next) =>
  previous.post.id === next.post.id
  && previous.post.updatedAt === next.post.updatedAt
  && previous.familyId === next.familyId
  && previous.currentUid === next.currentUid
  && previous.currentName === next.currentName
  && previous.currentAvatarUrl === next.currentAvatarUrl
  && previous.memberByUid === next.memberByUid
  && previous.canModerate === next.canModerate
  && previous.visibilityStore === next.visibilityStore
  && previous.onCommentFocus === next.onCommentFocus
  && previous.onCommentScrollLockChange === next.onCommentScrollLockChange
  && previous.onEditRequest === next.onEditRequest
  && sameLinkedPersonList(previous.linkedPersons, next.linkedPersons),
);

export default function MomentsScreen() {
  const __a3Theme = useA3Theme();

  const __a3Colors = __a3Theme.colors;
  const __a3_styles = useA3LegacyStyles(styles);

  const themeRevision = useBloomThemeRevision();
  const router = useRouter();
  const { user, userProfile, activeFamilyId, families } = useAuth();
  const params = useLocalSearchParams<{ personId?: string | string[]; highlightMomentId?: string | string[]; highlightFamilyId?: string | string[]; drafts?: string | string[] }>();
  const requestedPersonId = Array.isArray(params.personId) ? params.personId[0] : params.personId;
  const highlightMomentId = Array.isArray(params.highlightMomentId) ? params.highlightMomentId[0] : params.highlightMomentId;
  const highlightFamilyId = Array.isArray(params.highlightFamilyId) ? params.highlightFamilyId[0] : params.highlightFamilyId;
  const { width: screenWidth } = useWindowDimensions();
  const listRef = useRef<FlatList<FeedItem>>(null);
  const feedItemsRef = useRef<FeedItem[]>([]);
  const listOffsetRef = useRef(0);
  const focusedCommentInputRef = useRef<React.ElementRef<typeof BloomScaledInput> | null>(null);
  const keyboardTopRef = useRef<number | null>(null);
  const [keyboardReserve, setKeyboardReserve] = useState(0);
  const [commentScrollLocked, setCommentScrollLocked] = useState(false);
  const [modal, setModal] = useState(false);
  const [draftCenter,setDraftCenter]=useState(false);
  const [composerDirty, setComposerDirty] = useState(false);
  const [caption, setCaption] = useState("");
  const [richBody,setRichBody]=useState<string|null>(null);
  const [memoryPrompt, setMemoryPrompt] = useState<string | null>(null);
  const {files:selected,setFiles:setSelected,status:mediaStatus,fileStates:mediaFileStates,cancelPreparation:cancelMediaPreparation,getReadyFiles}=usePreparedMomentFiles();
  const pickerBusy=useRef(false);const [picking,setPicking]=useState(false);
  const createLock=useRef(false);
  const selectedRef=useRef(selected);selectedRef.current=selected;
  const [previewGridWidth, setPreviewGridWidth] = useState(0);
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [timelineAudience, setTimelineAudience] = useState<"self" | "family" | "persons">("self");
  const [notifyFamily, setNotifyFamily] = useState(false);
  const [editPost, setEditPost] = useState<MomentPost | null>(null);
  const [editCaption, setEditCaption] = useState("");
  const [editRichBody,setEditRichBody]=useState<string|null>(null);
  const [editTimelineAudience, setEditTimelineAudience] = useState<"self" | "family" | "persons">("self");
  const [editNotifyFamily, setEditNotifyFamily] = useState(false);
  const [editPersonIds, setEditPersonIds] = useState<string[]>([]);
  const [editExistingMedia, setEditExistingMedia] = useState<MomentMedia[]>([]);
  const {files:editNewFiles,setFiles:setEditNewFiles,status:editMediaStatus,fileStates:editMediaFileStates,cancelPreparation:cancelEditMediaPreparation,getReadyFiles:getReadyEditFiles}=usePreparedMomentFiles();
  const editPickerBusy=useRef(false);const [editPicking,setEditPicking]=useState(false);
  const {task:editTask,startEdit,retryEdit,discardEdit}=useMomentEdit();
  const [editUploadedFiles, setEditUploadedFiles] = useState<Array<{ fileId: string; assetId: string; media: MomentMedia; metadataSynced: boolean }>>([]);
  const [editBusy, setEditBusy] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const formScope=JSON.stringify([user?.uid,activeFamilyId]);const previousFormScope=useRef(formScope);
  const composerScope=useRef(formScope);
  useEffect(()=>{if(previousFormScope.current===formScope)return;previousFormScope.current=formScope;setModal(false);setCaption("");setRichBody(null);discardRestoredImages(selectedRef.current);setSelected([]);setPersonIds([]);setComposerDirty(false);setEditPost(null);setEditRichBody(null);setEditCaption("");setEditNewFiles([]);setEditUploadedFiles([]);setEditDirty(false);},[formScope]);
  const [moderationVisible, setModerationVisible] = useState(false);
  const [hiddenPosts, setHiddenPosts] = useState<MomentPost[]>([]);
  const [moderationBusyId, setModerationBusyId] = useState<string | null>(null);
  const [highlight,setHighlight]=useState<{owner:string;post:MomentPost}|null>(null);
  const [highlightOpening, setHighlightOpening] = useState(false);
  const highlightFetchRef = useRef(0);
  const highlightScope=useVerifiedFamilyQueryScope(activeFamilyId);
  const highlightedMoment=highlight&&highlight.owner===highlightScope?highlight.post:null;
  const visibilityStoreRef = useRef<MomentVisibilityStore | null>(null);
  if (!visibilityStoreRef.current) visibilityStoreRef.current = createMomentVisibilityStore();
  const visibilityStore = visibilityStoreRef.current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 24, minimumViewTime: 120 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const next = new Set<string>();
    viewableItems.forEach((token) => {
      const feedItem = token.item as FeedItem | undefined;
      if (feedItem?.kind === "post") next.add(feedItem.item.id);
    });
    visibilityStoreRef.current?.replaceVisibleIds(next);
  }).current;



  const membership = families.find((item) => item.familyId === activeFamilyId);
  const canModerate = membership?.role === "admin" || membership?.role === "owner";
  const { openMediaViewer } = useMediaViewer();
  const { finishTask, failTask } = useBloomTaskToast();
  const { confirm, inform } = useBloomDialog();
  const { memberByUid } = useFamilyMembers(activeFamilyId, { runtimeTabId: "moments" });
  const consumedPersonParamRef = useRef<string | null>(null);
  const {
    failedPendingMoments,
    publishMoment,
    retryMoment,
    removePendingMoment,
    reconcilePublished,checkUnconfirmedPublications,
  } = useMomentPublish();
  const {
    moments,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    retry,
    error,
  } = useFamilyMoments(activeFamilyId);
  const linkedPersonIds = useMemo(
    () => Array.from(new Set(moments.flatMap((item) => item.personIds || []))),
    [moments],
  );
  const { personById: linkedPersonById } = useFamilyPersonsByIds(activeFamilyId, linkedPersonIds);
  const personDirectoryEnabled = !!activeFamilyId && (!!requestedPersonId || modal || !!editPost);
  const { persons, personById: directoryPersonById } = useFamilyPersonDirectory(activeFamilyId, personDirectoryEnabled);
  const personById = useMemo(() => {
    if (!directoryPersonById.size) return linkedPersonById;
    if (!linkedPersonById.size) return directoryPersonById;
    return new Map([...linkedPersonById, ...directoryPersonById]);
  }, [directoryPersonById, linkedPersonById]);
  useTabStartupTask("moments", !loading);


  useEffect(() => {
    if (!requestedPersonId || !directoryPersonById.has(requestedPersonId) || consumedPersonParamRef.current === requestedPersonId) return;
    consumedPersonParamRef.current = requestedPersonId;
    setPersonIds([requestedPersonId]);
    setTimelineAudience("persons");
    setComposerDirty(false);
    setModal(true);
    router.setParams({ personId: undefined } as never);
  }, [directoryPersonById, requestedPersonId, router]);

  useEffect(() => {
    setHiddenPosts(old=>old.length?[]:old);
    setModerationVisible(false);
  }, [activeFamilyId, canModerate]);

  useTabLiveEffect("moments", (scope) => {
    if (!activeFamilyId || !canModerate) return;
    return subscribeSharedRealtime<MomentPost[]>({
      key: `moments.moderation_hidden:${activeFamilyId}`,
      listenerName: "moments.moderation_hidden",
      start: (onData, onError) => momentsService.subscribeHiddenForModeration(activeFamilyId, onData, onError),
      onData: (items) => { if (scope.isCurrent()) setHiddenPosts(old=>!old.length&&!items.length?old:items); },
      onError: () => { if (scope.isCurrent()) setHiddenPosts([]); },
    });
  }, [activeFamilyId, canModerate]);

  const restoreHiddenPost = useCallback(async (postId: string) => {
    if (!activeFamilyId || !canModerate || moderationBusyId) return;
    setModerationBusyId(postId);
    try {
      await momentsService.setModerationStatus(activeFamilyId, postId, "visible");
    } catch {
      void inform({ title: "Chưa khôi phục được", message: "Bloom chưa đưa bài trở lại trang Kỷ niệm. Bạn thử lại nhé.", icon: "refresh-outline" });
    } finally {
      setModerationBusyId(null);
    }
  }, [activeFamilyId, canModerate, moderationBusyId]);

  // Only failed tasks cross the publish-provider Context boundary. Queued/uploading/
  // publishing checkpoints stay provider-local, so a live upload cannot invalidate
  // this media-heavy screen or its VirtualizedList while the user is scrolling.
  const familyPending = useMemo(
    () => failedPendingMoments.filter((item) => item.familyId === activeFamilyId),
    [activeFamilyId, failedPendingMoments],
  );

  const feedItems = useMemo<FeedItem[]>(() => {
    const posts = [...moments];
    if (highlightedMoment && !posts.some((item) => item.id === highlightedMoment.id)) posts.unshift(highlightedMoment);
    return [
      ...familyPending.map((item) => ({ kind: "pending" as const, key: `pending-${item.localId}`, item })),
      ...posts.map((item) => ({ kind: "post" as const, key: `post-${item.id}`, item })),
    ];
  }, [familyPending, highlightedMoment, moments]);

  feedItemsRef.current = feedItems;

  useEffect(()=>{
    setHighlight(null);
    setHighlightOpening(false);
    ++highlightFetchRef.current;
    return()=>{++highlightFetchRef.current;};
  },[activeFamilyId,highlightScope]);

  useEffect(() => {
    if (!highlightMomentId || !activeFamilyId || !highlightScope) return;
    if (highlightFamilyId && highlightFamilyId !== activeFamilyId) return;

    const existingIndex = feedItems.findIndex((item) => item.kind === "post" && item.item.id === highlightMomentId);
    if (existingIndex >= 0) {
      const scrollId=++highlightFetchRef.current;
      setHighlightOpening(false);
      requestAnimationFrame(() => {
        if(scrollId!==highlightFetchRef.current)return;
        listRef.current?.scrollToIndex({ index: existingIndex, animated: true, viewPosition: 0.08 });
      });
      router.setParams({ highlightMomentId: undefined, highlightFamilyId: undefined } as never);
      return;
    }

    const requestId = ++highlightFetchRef.current;
    setHighlightOpening(true);
    const targetPromise=momentDeepLinkCache.getPending(activeFamilyId,highlightMomentId)
      ?? momentDeepLinkCache.prefetch(activeFamilyId,highlightMomentId,
        ()=>momentsService.getByIdFromServer(activeFamilyId, highlightMomentId));
    void targetPromise
      .then((post) => {
        if (requestId !== highlightFetchRef.current)return;
        if(!post){setHighlightOpening(false);return;}
        setHighlight({owner:highlightScope,post});
        momentDeepLinkCache.clear(activeFamilyId, highlightMomentId);
        requestAnimationFrame(() => {
          // Pending cards may sit before the injected post; find the exact index after state commit.
          requestAnimationFrame(() => {
            if (requestId !== highlightFetchRef.current) return;
            const index = feedItemsRef.current.findIndex((item) => item.kind === "post" && item.item.id === highlightMomentId);
            if (index >= 0) listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.08 });
            setHighlightOpening(false);
          });
        });
      })
      .catch(() => {
        if (requestId === highlightFetchRef.current) setHighlightOpening(false);
      })
      .finally(() => {
        if (requestId === highlightFetchRef.current) {
          router.setParams({ highlightMomentId: undefined, highlightFamilyId: undefined } as never);
        }
      });
  }, [activeFamilyId, highlightScope, feedItems, highlightFamilyId, highlightMomentId, router]);




  useTabLiveEffect("moments", () => {
    if (!activeFamilyId || moments.length === 0) return;
    reconcilePublished(activeFamilyId, moments);
  }, [activeFamilyId, moments, reconcilePublished]);

  const revealCommentInput = useCallback((input: TextInput | null) => {
    focusedCommentInputRef.current = input;
    if (!input) return;

    const reveal = () => {
      requestAnimationFrame(() => {
        input.measureInWindow((_x, y, _width, height) => {
          const keyboardTop = keyboardTopRef.current;
          if (keyboardTop == null) return;
          const safeBottom = keyboardTop - 22;
          const overlap = y + height - safeBottom;
          if (overlap <= 0) return;
          listRef.current?.scrollToOffset({
            offset: Math.max(0, listOffsetRef.current + overlap + 18),
            animated: true,
          });
        });
      });
    };

    setTimeout(reveal, Platform.OS === "android" ? 90 : 35);
    setTimeout(reveal, Platform.OS === "android" ? 240 : 130);
  }, []);

  useTabLiveEffect("moments", () => {
    const onShow = (event: any) => {
      const frame = event.endCoordinates;
      const screenHeight = Dimensions.get("screen").height;
      keyboardTopRef.current = frame.screenY > 0 ? frame.screenY : Math.max(0, screenHeight - frame.height);
      setKeyboardReserve(Platform.OS === "android" ? Math.min(Math.max(frame.height, 0), 380) : 0);
      revealCommentInput(focusedCommentInputRef.current);
    };
    const onHide = () => {
      keyboardTopRef.current = null;
      focusedCommentInputRef.current = null;
      setKeyboardReserve(0);
    };
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);
    return () => {
      showSub.remove();
      hideSub.remove();
      keyboardTopRef.current = null;
      focusedCommentInputRef.current = null;
    };
  }, [revealCommentInput]);

  const availablePreviewWidth = previewGridWidth || Math.max(240, Math.min(screenWidth, 560) - 40);
  const previewColumns = availablePreviewWidth >= 390 ? 4 : availablePreviewWidth >= 275 ? 3 : 2;
  // Render every selected item (up to 10). The previous 2-row slice silently
  // concealed four selections on narrow phones, preventing removal before post.
  const previewItems = selected;
  const previewTileSize = Math.max(
    56,
    Math.floor((availablePreviewWidth - (previewColumns - 1) * SPACING.sm - 2) / previewColumns),
  );

  const pickMedia = async () => {
    if(pickerBusy.current)return;pickerBusy.current=true;setPicking(true);
    const scopeAtPick=composerScope.current;
    try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") {
      void inform({ title: "Cần cấp quyền 🌸", message: "Cho phép Family Bloom truy cập ảnh/video để chia sẻ khoảnh khắc nhé.", icon: "images-outline" });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      quality: 1,
      selectionLimit: 10,
    });

    if (!result.canceled && scopeAtPick===composerScope.current && scopeAtPick===previousFormScope.current) {
      setComposerDirty(true);
      discardRestoredImages(selectedRef.current);
      setSelected(
        result.assets.map((asset, index) => ({
          id: `moment-${Date.now()}-${index}`,
          uri: asset.uri,
          type: asset.type === "video" ? "video" : "image",
          mimeType: asset.mimeType || (asset.type === "video" ? "video/mp4" : "image/jpeg"),
          fileName: asset.fileName || `moment-${index}`,
          fileSize: asset.fileSize ?? null,
          width: asset.width ?? null,
          height: asset.height ?? null,
          duration: asset.duration ?? null,
        })),
      );
    }
    }catch(error){failTask(error,{title:"Chưa mở được ảnh/video",message:"Bạn thử chọn lại nhé."});}finally{pickerBusy.current=false;setPicking(false);}
  };

  const removeSelected = (id: string) => { setComposerDirty(true); discardRestoredImages(selectedRef.current.filter(item=>item.id===id)); setSelected((current) => current.filter((item) => item.id !== id)); };
  const openComposer = useCallback(() => {
    setDraftCenter(false);
    composerScope.current=formScope;
    createLock.current=false;
    setPersonIds([]);
    setMemoryPrompt(null);
    setTimelineAudience("self");
    setNotifyFamily(false);
    setComposerDirty(false);
    setModal(true);
  }, [formScope]);

  const openDraftCenter=useCallback(()=>{openComposer();setDraftCenter(true);},[openComposer]);
  // A Settings entry may open the existing private draft manager, never replace an active composer.
  const requestedDrafts=Array.isArray(params.drafts)?params.drafts[0]:params.drafts;
  useEffect(()=>{if(requestedDrafts!=='1')return;router.setParams({drafts:undefined});if(momentDraftEnabled&&user?.uid&&activeFamilyId&&!modal&&!editPost)openDraftCenter();},[requestedDrafts,router,user?.uid,activeFamilyId,modal,editPost,openDraftCenter]);
  const closeComposerNow = useCallback(() => {
    setDraftCenter(false);
    setModal(false);
    if(momentDraftEnabled){setCaption("");setRichBody(null);discardRestoredImages(selectedRef.current);setSelected([]);setPersonIds([]);setTimelineAudience("self");setNotifyFamily(false);setMemoryPrompt(null);}
    setComposerDirty(false);
  }, []);

  const requestCloseComposer = useCallback(() => {
    if (!composerDirty) {
      closeComposerNow();
      return;
    }
    void confirm({
      eyebrow: "KHOẢNH KHẮC ĐANG VIẾT",
      title: "Hủy khoảnh khắc này?",
      message: "Ảnh, lời nhắn và lựa chọn bạn vừa thêm chưa được đăng. Bloom có thể giữ trang này để bạn viết tiếp.",
      icon: "images-outline",
      cancelLabel: "Viết tiếp",
      confirmLabel: "Hủy thay đổi",
      destructive: true,
    }).then((discard) => { if (discard) closeComposerNow(); });
  }, [closeComposerNow, composerDirty, confirm]);

  const create = () => {
    const readyFiles=getReadyFiles();
    if(createLock.current||pickerBusy.current||!readyFiles||editTask?.status==="running")return;
    if (composerScope.current!==formScope || !activeFamilyId || !user || !userProfile || (!caption.trim() && !readyFiles.length)) return;
    if (timelineAudience === "persons" && personIds.length === 0) {
      void inform({ title: "Chọn thành viên", message: "Hãy chọn ít nhất một người cho Dòng thời gian, hoặc chuyển về Tôi / Toàn gia đình.", icon: "people-outline" });
      return;
    }
    createLock.current=true;
    try{publishMoment({
      familyId: activeFamilyId,
      author: {
        uid: user.uid,
        displayName: userProfile.displayName,
        avatarUrl: userProfile.avatarUrl || undefined,
      },
      caption,richBody,
      personIds: timelineAudience === "persons" ? personIds : [],
      timelineAudience,
      notifyFamily: timelineAudience === "family" && notifyFamily,
      additionalFamilyIds: [],
      files: readyFiles,
    });}catch(error){createLock.current=false;failTask(error,{title:"Chưa đăng được kỷ niệm"});return;}
    setCaption("");setRichBody(null);
    setSelected([]);
    setPersonIds([]);
    setTimelineAudience("self");
    setNotifyFamily(false);
    setComposerDirty(false);
    setModal(false);
  };

  const openEditPost = useCallback((post: MomentPost) => {
    if(editTask){void inform({title:"Kỷ niệm đang được cập nhật",message:"Hãy hoàn tất lần cập nhật trước trên trang Kỷ niệm.",icon:"images-outline"});return;}
    setEditPost(post);
    setEditCaption(post.caption);setEditRichBody(post.richBody??null);
    setEditTimelineAudience(post.timelineAudience || (post.personIds?.length ? "persons" : "self"));
    setEditNotifyFamily(post.timelineAudience === "family" && post.notifyFamily === true);
    setEditPersonIds([...(post.personIds || [])]);
    setEditExistingMedia([...(post.media || [])]);
    setEditNewFiles([]);
    setEditUploadedFiles([]);
    setEditDirty(false);
  }, [editTask,inform,setEditNewFiles]);

  const discardEditUploads = useCallback(() => {
    if (!editUploadedFiles.length) return;
    void mediaService.markCleanupPendingMany(editUploadedFiles.map((item) => item.assetId)).catch(() => undefined);
  }, [editUploadedFiles]);

  const closeEditPostNow = useCallback(() => {
    if (editBusy) return;
    discardEditUploads();
    setEditPost(null);
    setEditNewFiles([]);
    setEditUploadedFiles([]);
    setEditDirty(false);
  }, [discardEditUploads, editBusy]);

  const requestCloseEditPost = useCallback(() => {
    if (editBusy) return;
    if (!editDirty) {
      closeEditPostNow();
      return;
    }
    void confirm({
      eyebrow: "CHỈNH KỶ NIỆM",
      title: "Bỏ những thay đổi này?",
      message: "Kỷ niệm vẫn an toàn như trước. Những chỉnh sửa chưa lưu sẽ được bỏ đi.",
      icon: "create-outline",
      cancelLabel: "Chỉnh tiếp",
      confirmLabel: "Bỏ thay đổi",
      destructive: true,
    }).then((discard) => { if (discard) closeEditPostNow(); });
  }, [closeEditPostNow, confirm, editBusy, editDirty]);

  const pickEditMedia = useCallback(async () => {
    if (!editPost || editBusy || editPickerBusy.current) return;
    editPickerBusy.current=true;setEditPicking(true);const scopeAtPick=previousFormScope.current;
    try {
    const remaining = Math.max(0, 10 - editExistingMedia.length - editNewFiles.length);
    if (!remaining) {
      void inform({ title: "Đã đủ 10 tệp", message: "Bạn có thể bỏ bớt ảnh/video hiện tại rồi chọn tệp khác nhé.", icon: "images-outline" });
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") {
      void inform({ title: "Cần cấp quyền 🌸", message: "Cho phép Family Bloom truy cập ảnh/video để cập nhật kỷ niệm nhé.", icon: "images-outline" });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      quality: 1,
      selectionLimit: remaining,
    });
    if (result.canceled || scopeAtPick!==previousFormScope.current) return;
    setEditDirty(true);
    const picked = result.assets.map((asset, index) => ({
      id: `moment-edit-${Date.now()}-${index}`,
      uri: asset.uri,
      type: asset.type === "video" ? "video" as const : "image" as const,
      mimeType: asset.mimeType || (asset.type === "video" ? "video/mp4" : "image/jpeg"),
      fileName: asset.fileName || `moment-edit-${index}`,
      fileSize: asset.fileSize ?? null,
      width: asset.width ?? null,
      height: asset.height ?? null,
      duration: asset.duration ?? null,
    }));
    setEditNewFiles((current) => [...current, ...picked].slice(0, Math.max(0, 10 - editExistingMedia.length)));
    }catch(error){failTask(error,{title:"Chưa mở được ảnh/video",message:"Bạn thử chọn lại nhé."});}finally{editPickerBusy.current=false;setEditPicking(false);}
  }, [editBusy, editExistingMedia.length, editNewFiles.length, editPost, failTask, inform,setEditNewFiles]);

  const saveEditedPost = useCallback(() => {
    const readyFiles=getReadyEditFiles();
    if(!editPost||!activeFamilyId||editPost.familyId!==activeFamilyId||!user||editPost.authorUid!==user.uid||editBusy||editPickerBusy.current||!readyFiles)return;
    if(editTimelineAudience==='persons'&&!editPersonIds.length){void inform({title:'Chọn thành viên',message:'Hãy chọn ít nhất một người liên quan.',icon:'people-outline'});return;}
    if(!editCaption.trim()&&!editExistingMedia.length&&!readyFiles.length){void inform({title:'Kỷ niệm đang trống',message:'Hãy giữ lại lời nhắn, ảnh hoặc video.',icon:'heart-outline'});return;}
    const accepted=startEdit({post:editPost,uid:user.uid,familyId:activeFamilyId,caption:editCaption,richBody:editRichBody,existing:editExistingMedia,files:readyFiles,personIds:editPersonIds,audience:editTimelineAudience,notify:editNotifyFamily,uploaded:editUploadedFiles});
    if(!accepted){void inform({title:'Chưa thể lưu lúc này',message:'Hãy chờ lần đăng hoặc cập nhật trước hoàn tất rồi thử lại.',icon:'images-outline'});return;}
    setEditPost(null);setEditNotifyFamily(false);setEditNewFiles([]);setEditUploadedFiles([]);setEditDirty(false);
  },[activeFamilyId,editBusy,editCaption,editRichBody,editExistingMedia,editPersonIds,editPost,editTimelineAudience,editNotifyFamily,editUploadedFiles,getReadyEditFiles,startEdit,user,inform,setEditNewFiles]);

  const openEditMediaAt = useCallback((index: number) => {
    if (!editPost) return;
    const items = [
      ...editExistingMedia.map((media) => ({ id: media.id, type: media.type, uri: media.secureUrl, thumbnailUri: media.thumbnailUrl || null, caption: editCaption.trim() || null })),
      ...editNewFiles.map((file) => ({ id: file.id, type: file.type, uri: file.uri, caption: editCaption.trim() || null })),
    ];
    if (!items.length) return;
    openMediaViewer({ items, initialIndex: index, title: "Sửa kỷ niệm" });
  }, [editCaption, editExistingMedia, editNewFiles, editPost, openMediaViewer]);

  const openSelectedAt = (index: number) => {
    openMediaViewer({
      items: selected.map((file) => ({
        id: file.id,
        type: file.type,
        uri: file.uri,
        caption: caption.trim() || null,
      })),
      initialIndex: index,
      title: "Khoảnh khắc mới",
    });
  };

  const linkedPersonsByPostId = useMemo(() => {
    const byPostId = new Map<string, LinkedPerson[]>();
    const posts = highlightedMoment && !moments.some((item) => item.id === highlightedMoment.id)
      ? [highlightedMoment, ...moments]
      : moments;
    posts.forEach((post) => {
      if (!post.personIds?.length) return;
      const linked = post.personIds
        .map((id) => personById.get(id))
        .filter((person) => !!person)
        .map((person) => ({ id: person!.id, name: person!.nickname || person!.displayName }));
      if (linked.length) byPostId.set(post.id, linked);
    });
    return byPostId;
  }, [highlightedMoment, moments, personById]);

  const renderFeedItem = useCallback(({ item }: { item: FeedItem }) => {
    if (item.kind === "pending") {
      return (
        <View style={__a3_styles.feedItemInset}>
          <PendingMomentCard
            item={item.item}
            onRetry={() => retryMoment(item.item.localId)}
            onRemove={() => removePendingMoment(item.item.localId)}
          />
        </View>
      );
    }

    const post = item.item;
    if (!activeFamilyId) return null;
    return (
      <MomentPostRow
        post={post}
        familyId={activeFamilyId}
        currentUid={user?.uid || ""}
        currentName={userProfile?.displayName || "Thành viên"}
        currentAvatarUrl={userProfile?.avatarUrl || undefined}
        onCommentFocus={revealCommentInput}
        onCommentScrollLockChange={setCommentScrollLocked}
        memberByUid={memberByUid}
        canModerate={canModerate}
        linkedPersons={linkedPersonsByPostId.get(post.id) ?? EMPTY_LINKED_PERSONS}
        visibilityStore={visibilityStore}
        onEditRequest={openEditPost}
      />
    );
  }, [activeFamilyId, canModerate, linkedPersonsByPostId, memberByUid, openEditPost, removePendingMoment, retryMoment, revealCommentInput, user?.uid, userProfile?.avatarUrl, userProfile?.displayName, visibilityStore, __a3_styles]);

  const listHeader = useMemo(() => (
    <View style={__a3_styles.headerBlock}>
      <BloomRouteEntrance>
      <BloomHeroHeader
        eyebrow="KỶ NIỆM"
        title="Những điều đáng nhớ"
        subtitle="Ảnh, video và những lời nhỏ bé cùng nở thành câu chuyện của nhà mình."
        variant="moment"
        compact
        roundedBottom
      />
      </BloomRouteEntrance>

      <View style={__a3_styles.headerInset}>
        <BloomCard tone="accent" style={__a3_styles.familyStrip}>
          <View style={__a3_styles.familyStripIcon}>
            <Ionicons name="images-outline" size={22} color={__a3Colors.primary} />
          </View>
          <View style={__a3_styles.familyStripCopy}>
            <Text style={__a3_styles.familyStripLabel}>TƯỜNG CỦA NHÀ</Text>
            <Text style={__a3_styles.familyStripName}>{membership?.familyName || "Gia đình của mình"}</Text>
          </View>
          <BloomPill
            icon="sparkles-outline"
            label={hasMore ? `${moments.length} gần nhất` : `${moments.length + familyPending.length} khoảnh khắc`}
          />
        </BloomCard>

        {editTask?.status==="failed"&&<BloomCard><Text style={{color:__a3Colors.primaryText,fontWeight:"700"}}>Kỷ niệm chưa cập nhật xong</Text><Text style={{color:__a3Colors.secondaryText}}>{editTask.error}</Text><BloomButton title="Thử lưu lại" onPress={retryEdit}/><BloomButton title="Bỏ lần cập nhật này" variant="outline" onPress={()=>{void confirm({title:"Bỏ lần cập nhật?",message:"Kỷ niệm đã lưu trước đó không bị xóa.",confirmLabel:"Bỏ",cancelLabel:"Giữ lại",destructive:true}).then(ok=>{if(ok)discardEdit();});}}/></BloomCard>}
        <BloomActionCard testID="moment-create-action" icon="images-outline" title="Thêm kỷ niệm" subtitle="Một bức ảnh, một câu chuyện hay lời thương để cả nhà giữ lại" onPress={openComposer} />

        {process.env.EXPO_PUBLIC_FAMILY_MOMENT_PUBLISH_RECOVERY_ENABLED==='1'&&user?.uid&&activeFamilyId&&<BloomActionCard icon="checkmark-circle-outline" title="Kiểm tra bài đăng chưa xác nhận" subtitle="Chỉ kiểm tra kết quả trên máy chủ, không tự đăng lại" onPress={()=>{void checkUnconfirmedPublications(user.uid,activeFamilyId).then(r=>inform({title:"Kết quả đăng bài",message:`Đã xác nhận ${r.confirmed} bài. Còn ${r.unresolved} bài chưa rõ kết quả; Bloom giữ nguyên media.`,icon:"checkmark-circle-outline"})).catch(()=>inform({title:"Chưa kiểm tra được",message:"Hãy thử lại khi có kết nối. Không tự gửi lại hoặc xóa media.",icon:"alert-circle-outline"}));}}/>}
        {momentDraftEnabled&&<BloomActionCard testID="moment-drafts-action" icon="document-text-outline" title="Bản nháp của tôi" subtitle="Mở, khôi phục và quản lý Kỷ niệm đang viết" onPress={openDraftCenter}/>}
        {canModerate && (
          <Pressable
            onPress={() => setModerationVisible(true)}
            style={({ pressed }) => [__a3_styles.moderationButton, pressed && __a3_styles.composePressed]}
          >
            <View style={__a3_styles.moderationIcon}>
              <Ionicons name="shield-checkmark-outline" size={18} color={__a3Colors.primary} />
            </View>
            <View style={__a3_styles.moderationCopy}>
              <Text style={__a3_styles.moderationTitle}>Kiểm duyệt trang Kỷ niệm</Text>
              <Text style={__a3_styles.moderationHint}>Người giữ nhà chỉ giúp ẩn hoặc đưa kỷ niệm trở lại · nội dung vẫn thuộc người tạo</Text>
            </View>
            <BloomPill icon="eye-off-outline" label={`${hiddenPosts.length} đang ẩn`} />
          </Pressable>
        )}
      </View>
    </View>
  ), [editTask,retryEdit,discardEdit,confirm,themeRevision, canModerate, familyPending.length, hasMore, hiddenPosts.length, membership?.familyName, moments.length, openComposer, openDraftCenter, checkUnconfirmedPublications, inform, user?.uid, activeFamilyId, __a3Colors, __a3_styles]);

  const listEmpty = useCallback(() => {
    if (loading) {
      return (
        <View style={__a3_styles.loadingState}>
          <View style={__a3_styles.loadingFlower}>
            <ActivityIndicator size="small" color={__a3Colors.primary} />
          </View>
          <Text style={__a3_styles.loadingTitle}>Bloom đang mở album của nhà…</Text>
          <Text style={__a3_styles.loadingText}>Chỉ những khoảnh khắc mới nhất được tải trước để mọi thứ luôn nhẹ nhàng.</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={__a3_styles.emptyWrap}>
          <BloomEmptyState
            icon="cloud-offline-outline"
            title="Bloom chưa mở được tường nhà"
            description="Có vẻ kết nối vừa chập chờn. Những kỷ niệm vẫn an toàn nhé."
          />
          <BloomButton title="Thử mở lại" icon="refresh-outline" onPress={retry} customStyle={__a3_styles.emptyButton} />
        </View>
      );
    }

    return (
      <View style={__a3_styles.emptyWrap}>
        <BloomEmptyState
          icon="camera-outline"
          title="Khoảnh khắc đầu tiên của nhà mình?"
          description="Đăng một tấm ảnh, video hoặc lời nhắn để mọi người cùng lưu giữ."
        />
        <BloomButton
          title="Chia sẻ khoảnh khắc"
          icon="add-circle-outline"
          onPress={openComposer}
          customStyle={__a3_styles.emptyButton}
        />
      </View>
    );
  }, [themeRevision, error, loading, openComposer, retry, __a3Colors, __a3_styles]);

  const listFooter = useCallback(() => {
    if (loadingMore) {
      return (
        <View style={__a3_styles.footerLoading}>
          <ActivityIndicator size="small" color={__a3Colors.primary} />
          <Text style={__a3_styles.footerLoadingText}>Đang mở thêm ký ức…</Text>
        </View>
      );
    }
    if (!hasMore && moments.length > 18) {
      return (
        <View style={__a3_styles.historyEnd}>
          <Ionicons name="flower-outline" size={17} color={__a3Colors.primary} />
          <Text style={__a3_styles.historyEndText}>Bạn đã đi tới cuối những khoảnh khắc đang có 🌷</Text>
        </View>
      );
    }
    return <View style={__a3_styles.footerSpacer} />;
  }, [themeRevision, hasMore, loadingMore, moments.length, __a3Colors, __a3_styles]);

  const listContentStyle = useMemo(
    () => [__a3_styles.listContent, keyboardReserve > 0 ? { paddingBottom: 164 + keyboardReserve } : null],
    [themeRevision, keyboardReserve, __a3_styles],
  );
  const handleEndReached = useCallback(() => {
    if (hasMore && !loadingMore) void loadMore();
  }, [hasMore, loadMore, loadingMore]);
  const handleScrollEnd = useCallback((event: any) => { listOffsetRef.current = event.nativeEvent.contentOffset.y; }, []);
  const handleScrollToIndexFailed = useCallback((info: { averageItemLength: number; index: number }) => {
    listRef.current?.scrollToOffset({ offset: Math.max(0, info.averageItemLength * info.index), animated: true });
  }, []);

  return (
    <ScreenContainer edgeToEdgeTop edgeToEdgeHorizontal backgroundColor={__a3Colors.background}>
      <StatusBar style={(__a3Theme.resolvedMode === 'dark' ? 'light' : 'dark')} />
      <KeyboardAvoidingView style={__a3_styles.listRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <FlatList
          ref={listRef}
          data={feedItems}
          keyExtractor={(item) => item.key}
          renderItem={renderFeedItem}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          ItemSeparatorComponent={FeedSeparator}
          contentContainerStyle={listContentStyle}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!commentScrollLocked}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.45}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          updateCellsBatchingPeriod={80}
          windowSize={5}
          removeClippedSubviews={Platform.OS === "android"}
          maintainVisibleContentPosition={MOMENTS_MAINTAIN_VISIBLE}
          onScrollEndDrag={handleScrollEnd}
          onMomentumScrollEnd={handleScrollEnd}
          onScrollToIndexFailed={handleScrollToIndexFailed}
        />
      </KeyboardAvoidingView>

      {highlightOpening && (
        <View pointerEvents="none" style={__a3_styles.deepLinkOpening}>
          <View style={__a3_styles.deepLinkOpeningCard}>
            <View style={__a3_styles.deepLinkOpeningIcon}>
              <Ionicons name="flower-outline" size={26} color={__a3Colors.primary} />
            </View>
            <Text style={__a3_styles.deepLinkOpeningTitle}>Đang mở kỷ niệm…</Text>
            <View style={__a3_styles.deepLinkOpeningProgress}>
              <ActivityIndicator size="small" color={__a3Colors.primary} />
              <Text style={__a3_styles.deepLinkOpeningText}>Đang đưa bạn tới đúng khoảnh khắc.</Text>
            </View>
          </View>
        </View>
      )}

      {editPost && <BloomFullScreenFlow
        visible
        eyebrow="SỬA KỶ NIỆM"
        title="Giữ câu chuyện đúng như bạn muốn"
        subtitle="Chỉnh lời nhắn, người liên quan và ảnh/video theo cách bạn muốn lưu giữ lâu dài."
        variant="moment"
        onBack={requestCloseEditPost}
        backDisabled={editBusy}
      >
        <BloomKeyboardScreen rootStyle={__a3_styles.sheetKeyboard} contentContainerStyle={__a3_styles.editMomentContent}>

              {!editRichBody?<BloomTextInput
                multiline
                value={editCaption}
                onChangeText={(value) => { setEditCaption(value); setEditDirty(true); }}
                placeholder="Viết lại lời bạn muốn lưu giữ…"
                leftIcon="heart-outline"
                containerStyle={__a3_styles.captionField}
              />:<Text>{editCaption}</Text>}
              <MomentFieldControl caption={editCaption} richBody={editRichBody} disabled={editBusy} onChange={v=>{setEditCaption(v.caption);setEditRichBody(v.richBody);setEditDirty(true);}}/>

              <View style={__a3_styles.timelineTargetBlock}>
                <Text style={__a3_styles.timelineTargetLabel}>KỶ NIỆM NÀY THUỘC VỀ</Text>
                <Text style={__a3_styles.timelineTargetHint}>Chọn nơi kỷ niệm xuất hiện trong dòng thời gian.</Text>
                <View style={__a3_styles.timelineTargetRow}>
                  {[
                    { key: "self" as const, label: "Tôi", icon: "person-outline" as const },
                    { key: "family" as const, label: "Toàn gia đình", icon: "people-outline" as const },
                    { key: "persons" as const, label: "Thành viên", icon: "flower-outline" as const },
                  ].map((item) => {
                    const active = editTimelineAudience === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        disabled={editBusy}
                        onPress={() => { setEditTimelineAudience(item.key); if (item.key !== "persons") setEditPersonIds([]); if (item.key !== "family") setEditNotifyFamily(false); setEditDirty(true); }}
                        style={({ pressed }) => [__a3_styles.timelineTargetChoice, active && __a3_styles.timelineTargetChoiceActive, pressed && __a3_styles.composePressed]}
                      >
                        <Ionicons name={item.icon} size={17} color={active ? __a3Colors.white : __a3Colors.primary} />
                        <Text style={[__a3_styles.timelineTargetChoiceText, active && __a3_styles.timelineTargetChoiceTextActive]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {editTimelineAudience === "family" && (
                <Pressable
                  disabled={editBusy}
                  onPress={() => { setEditNotifyFamily((value) => !value); setEditDirty(true); }}
                  style={({ pressed }) => [__a3_styles.notifyFamilyRow, editNotifyFamily && __a3_styles.notifyFamilyRowActive, pressed && __a3_styles.composePressed]}
                >
                  <View style={[__a3_styles.notifyFamilyIcon, editNotifyFamily && __a3_styles.notifyFamilyIconActive]}>
                    <Ionicons name={editNotifyFamily ? "notifications" : "notifications-outline"} size={19} color={editNotifyFamily ? __a3Colors.white : __a3Colors.primary} />
                  </View>
                  <View style={__a3_styles.notifyFamilyCopy}>
                    <Text style={__a3_styles.notifyFamilyTitle}>Thông báo cho cả nhà</Text>
                    <Text style={__a3_styles.notifyFamilyHint}>Tắt mặc định. Chỉ bật khi đây là kỷ niệm bạn muốn mọi người cùng chú ý.</Text>
                  </View>
                  <Ionicons name={editNotifyFamily ? "checkmark-circle" : "ellipse-outline"} size={22} color={editNotifyFamily ? __a3Colors.primary : __a3Colors.secondaryText} />
                </Pressable>
              )}

              {editTimelineAudience === "persons" && (
                <View style={__a3_styles.personPickerSection}>
                  <FamilyPersonMultiPicker
                    label="Chọn thành viên"
                    hint="Kỷ niệm sẽ vào dòng thời gian của người bạn chọn; người đã liên kết tài khoản sẽ thấy thông báo trong Chuyện trong nhà."
                    persons={persons}
                    selectedIds={editPersonIds}
                    onChange={(ids) => { setEditPersonIds(ids); setEditDirty(true); }}
                    disabled={editBusy}
                  />
                </View>
              )}

              <Pressable style={__a3_styles.mediaPicker} disabled={editBusy||editPicking} onPress={() => void pickEditMedia()}>
                <View style={__a3_styles.mediaPickerIcon}><Ionicons name="images-outline" size={22} color={__a3Colors.primary} /></View>
                <View style={__a3_styles.mediaPickerCopy}>
                  <Text style={__a3_styles.pickerTitle}>Ảnh / Video</Text>
                  <Text style={__a3_styles.pickerSub}>{editExistingMedia.length + editNewFiles.length}/10 tệp · có thể thêm hoặc bỏ</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={__a3Colors.secondaryText} />
              </Pressable>

              {(editExistingMedia.length > 0 || editNewFiles.length > 0) && (
                <View style={__a3_styles.previewGrid} onLayout={(event) => setPreviewGridWidth(event.nativeEvent.layout.width)}>
                  {[
                    ...editExistingMedia.map((media) => ({ id: `existing-${media.id}`, kind: "existing" as const, media })),
                    ...editNewFiles.map((file) => ({ id: `new-${file.id}`, kind: "new" as const, file })),
                  ].map((entry, index) => {
                    const uri = entry.kind === "existing"
                      ? (entry.media.thumbnailUrl || entry.media.secureUrl)
                      : entry.file.uri;
                    const type = entry.kind === "existing" ? entry.media.type : entry.file.type;
                    return (
                      <Pressable
                        key={entry.id}
                        onPress={() => openEditMediaAt(index)}
                        style={[__a3_styles.thumbWrap, { width: previewTileSize, height: previewTileSize }]}
                      >
                        {type === "video" && (entry.kind === "new" || !uri) ? (
                          <View style={__a3_styles.videoPreviewPlaceholder}><Ionicons name="videocam" size={24} color={__a3Colors.primary} /><Text style={__a3_styles.videoPreviewText}>VIDEO</Text></View>
                        ) : (
                          <Image source={{ uri }} style={__a3_styles.thumb} contentFit="cover" transition={0} cachePolicy="memory-disk" />
                        )}
                        {entry.kind==="new"&&editMediaFileStates[entry.id]&&<View pointerEvents="none" style={[BLOOM_ABSOLUTE_FILL,{backgroundColor:__a3Colors.surface,alignItems:"center",justifyContent:"center",gap:5}]}>{editMediaFileStates[entry.id]?.state==="preparing"&&<ActivityIndicator color={__a3Colors.primary}/>}<Text style={{fontSize:11,color:__a3Colors.primaryText,textAlign:"center"}}>{editMediaFileStates[entry.id]?.message??"Đang chuẩn bị…"}</Text></View>}
                        <Pressable
                          disabled={editBusy}
                          onPress={() => {
                            setEditDirty(true);
                            if (entry.kind === "existing") setEditExistingMedia((current) => current.filter((media) => media.id !== entry.media.id));
                            else {
                              setEditNewFiles((current) => current.filter((file) => file.id !== entry.file.id));
                              const uploaded = editUploadedFiles.find((item) => item.fileId === entry.file.id);
                              if (uploaded) {
                                void mediaService.markCleanupPending(uploaded.assetId).catch(() => undefined);
                                setEditUploadedFiles((current) => current.filter((item) => item.fileId !== entry.file.id));
                              }
                            }
                          }}
                          style={__a3_styles.removeThumb}
                          hitSlop={6}
                        >
                          <Ionicons name="close" size={13} color={__a3Colors.onPrimary} />
                        </Pressable>
                        {type === "video" && <View style={__a3_styles.videoBadge}><Ionicons name="play" size={12} color={__a3Colors.onPrimary} /></View>}
                      </Pressable>
                    );
                  })}
                </View>
              )}

          {editMediaStatus==="preparing"&&<BloomButton title="Hủy chuẩn bị ảnh/video" variant="outline" onPress={cancelEditMediaPreparation}/>}
          {editMediaStatus==="error"&&<BloomButton title="Thử chuẩn bị lại ảnh/video" variant="outline" onPress={()=>setEditNewFiles([...editNewFiles])}/>}
          <BloomButton
            title={editPicking||editMediaStatus==="preparing"?"Đang chuẩn bị ảnh/video…":editMediaStatus==="error"?"Kiểm tra lại ảnh/video":"Lưu thay đổi"}
            icon="checkmark-outline"
            keepTextWhileLoading
            isLoading={editBusy||editPicking||editMediaStatus==="preparing"}
            disabled={editBusy||editPicking||editMediaStatus!=="ready"}
            onPress={() => void saveEditedPost()}
          />
        </BloomKeyboardScreen>
      </BloomFullScreenFlow>}

      {moderationVisible && <BloomFullScreenFlow
        visible
        eyebrow="KIỂM DUYỆT KỶ NIỆM"
        title="Những bài đang tạm ẩn"
        subtitle="Bloom giữ quyền sửa và xóa cho người tạo; người giữ nhà chỉ giúp chăm sóc phần đang hiện trong Kỷ niệm."
        variant="moderation"
        compactHeader
        onBack={() => setModerationVisible(false)}
      >
        <View style={__a3_styles.moderationFullBody}>
          <Text style={__a3_styles.moderationPolicy}>Người giữ nhà chỉ giúp quyết định kỷ niệm có xuất hiện trên tường chung hay không. Người tạo vẫn giữ quyền sửa hoặc xóa câu chuyện của mình.</Text>
          <FlatList
            data={hiddenPosts}
            keyExtractor={(item) => item.id}
            contentContainerStyle={hiddenPosts.length ? __a3_styles.hiddenList : __a3_styles.hiddenListEmpty}
            ListEmptyComponent={
              <BloomEmptyState
                icon="shield-checkmark-outline"
                title="Không có bài nào đang ẩn"
                description="Trang Kỷ niệm hiện đang hiển thị tất cả bài hợp lệ của gia đình."
              />
            }
            renderItem={({ item }) => (
              <View style={__a3_styles.hiddenPostCard}>
                <View style={__a3_styles.hiddenPostIcon}>
                  <Ionicons name="eye-off-outline" size={18} color={__a3Colors.secondaryText} />
                </View>
                <View style={__a3_styles.hiddenPostCopy}>
                  <Text style={__a3_styles.hiddenPostAuthor}>{item.authorName}</Text>
                  <Text style={__a3_styles.hiddenPostCaption} numberOfLines={3}>{item.caption || "Khoảnh khắc không có lời nhắn"}</Text>
                </View>
                <Pressable
                  disabled={moderationBusyId === item.id}
                  onPress={() => void restoreHiddenPost(item.id)}
                  style={({ pressed }) => [__a3_styles.restoreButton, pressed && __a3_styles.composePressed]}
                >
                  {moderationBusyId === item.id
                    ? <ActivityIndicator size="small" color={__a3Colors.onPrimary} />
                    : <Ionicons name="eye-outline" size={17} color={__a3Colors.onPrimary} />}
                  <Text style={__a3_styles.restoreText}>Cho hiện</Text>
                </Pressable>
              </View>
            )}
          />
        </View>
      </BloomFullScreenFlow>}

      {modal && <BloomFullScreenFlow
        visible
        eyebrow="KHOẢNH KHẮC MỚI"
        title="Chia sẻ một điều đáng nhớ"
        subtitle="Một lời nhắn nhỏ, một tấm ảnh hay một video đều có thể thành ký ức đẹp của cả nhà."
        variant="moment"
        onBack={requestCloseComposer}
      >
        <BloomKeyboardScreen rootStyle={__a3_styles.sheetKeyboard} contentContainerStyle={__a3_styles.sheetContent}>
          {draftCenter&&(<MomentDraftPanel initialList={draftCenter} uid={user?.uid||""} familyId={activeFamilyId||""} fields={{caption,richBody,audience:timelineAudience,notify:notifyFamily,personIds}} hasAttachments={selected.length>0} attachments={getReadyFiles()??[]} disabled={composerScope.current!==formScope||mediaStatus!=="ready"} onRestore={(v,images)=>{discardRestoredImages(selectedRef.current);setSelected(images);setCaption(v.caption);setRichBody(v.richBody);setTimelineAudience(v.audience);setNotifyFamily(v.notify);setPersonIds(v.personIds);setMemoryPrompt(null);setComposerDirty(true);}}/>)}
              {!richBody?<BloomTextInput
                multiline
                value={caption}
                onChangeText={(value) => { setCaption(value); setComposerDirty(true); }}
                placeholder="Hôm nay nhà mình có chuyện gì vui?"
                leftIcon="heart-outline"
                containerStyle={__a3_styles.captionField}
              />:<Text>{caption}</Text>}
              <MomentFieldControl caption={caption} richBody={richBody} onChange={v=>{setCaption(v.caption);setRichBody(v.richBody);setComposerDirty(true);}}/>

              <View style={__a3_styles.promptBlock}>
                <Text style={__a3_styles.promptHeading}>CHỌN MỘT Ý TƯỞNG ĐỂ BẮT ĐẦU <Ionicons name="sparkles-outline" size={13} /></Text>
                <Text style={__a3_styles.promptSub}>6 biểu tượng gợi ý chỉ hiện khi thêm kỷ niệm, không hiển thị trên bài đăng.</Text>
                <View style={__a3_styles.promptGrid}>
                  {([
                    { id: "joy", icon: "happy-outline", title: "Niềm vui", starter: "Hôm nay cả nhà vui vì " },
                    { id: "together", icon: "people-outline", title: "Sum vầy", starter: "Một khoảnh khắc sum vầy: " },
                    { id: "trip", icon: "airplane-outline", title: "Chuyến đi", starter: "Chuyến đi đáng nhớ: " },
                    { id: "birthday", icon: "gift-outline", title: "Sinh nhật", starter: "Một ngày sinh nhật thật thương: " },
                    { id: "gratitude", icon: "heart-outline", title: "Yêu thương", starter: "Điều mình muốn nói với nhà: " },
                    { id: "milestone", icon: "ribbon-outline", title: "Dấu mốc", starter: "Hôm nay đánh dấu một điều đặc biệt: " },
                  ] as const).map((idea) => (
                    <Pressable key={idea.id} accessibilityRole="button" accessibilityLabel={`Gợi ý ${idea.title}`} onPress={() => { setMemoryPrompt(idea.id); setCaption(value => value.trim() ? value : idea.starter); setComposerDirty(true); }} style={[__a3_styles.promptChoice, memoryPrompt === idea.id && __a3_styles.promptChoiceActive]}>
                      <Ionicons name={idea.icon} size={22} color={__a3Colors.primary} />
                      <Text style={__a3_styles.promptChoiceText}>{idea.title}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={__a3_styles.timelineTargetBlock}>
                <Text style={__a3_styles.timelineTargetLabel}>KỶ NIỆM NÀY THUỘC VỀ</Text>
                <Text style={__a3_styles.timelineTargetHint}>Chỉ quyết định nơi xuất hiện trên Dòng thời gian, không thay đổi quyền xem bài.</Text>
                <View style={__a3_styles.timelineTargetRow}>
                  {[
                    { key: "self" as const, label: "Tôi", icon: "person-outline" as const },
                    { key: "family" as const, label: "Toàn gia đình", icon: "people-outline" as const },
                    { key: "persons" as const, label: "Thành viên", icon: "flower-outline" as const },
                  ].map((item) => {
                    const active = timelineAudience === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => { setTimelineAudience(item.key); if (item.key !== "persons") setPersonIds([]); if (item.key !== "family") setNotifyFamily(false); setComposerDirty(true); }}
                        style={({ pressed }) => [__a3_styles.timelineTargetChoice, active && __a3_styles.timelineTargetChoiceActive, pressed && __a3_styles.composePressed]}
                      >
                        <Ionicons name={item.icon} size={17} color={active ? __a3Colors.white : __a3Colors.primary} />
                        <Text style={[__a3_styles.timelineTargetChoiceText, active && __a3_styles.timelineTargetChoiceTextActive]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {timelineAudience === "family" && (
                <Pressable
                  onPress={() => { setNotifyFamily((value) => !value); setComposerDirty(true); }}
                  style={({ pressed }) => [__a3_styles.notifyFamilyRow, notifyFamily && __a3_styles.notifyFamilyRowActive, pressed && __a3_styles.composePressed]}
                >
                  <View style={[__a3_styles.notifyFamilyIcon, notifyFamily && __a3_styles.notifyFamilyIconActive]}>
                    <Ionicons name={notifyFamily ? "notifications" : "notifications-outline"} size={19} color={notifyFamily ? __a3Colors.white : __a3Colors.primary} />
                  </View>
                  <View style={__a3_styles.notifyFamilyCopy}>
                    <Text style={__a3_styles.notifyFamilyTitle}>Thông báo cho cả nhà</Text>
                    <Text style={__a3_styles.notifyFamilyHint}>Mặc định tắt để Chuyện trong nhà luôn nhẹ nhàng, không làm phiền mọi người.</Text>
                  </View>
                  <Ionicons name={notifyFamily ? "checkmark-circle" : "ellipse-outline"} size={22} color={notifyFamily ? __a3Colors.primary : __a3Colors.secondaryText} />
                </Pressable>
              )}

              {timelineAudience === "persons" && (
                <View style={__a3_styles.personPickerSection}>
                  <FamilyPersonMultiPicker
                    label="Chọn thành viên"
                    hint="Kỷ niệm sẽ vào dòng thời gian của người bạn chọn; người đã liên kết tài khoản sẽ thấy thông báo trong Chuyện trong nhà."
                    persons={persons}
                    selectedIds={personIds}
                    onChange={(ids) => { setPersonIds(ids); setComposerDirty(true); }}
                  />
                </View>
              )}

              <Pressable style={__a3_styles.mediaPicker} disabled={picking} onPress={pickMedia}>
                <View style={__a3_styles.mediaPickerIcon}>
                  <Ionicons name="images-outline" size={22} color={__a3Colors.primary} />
                </View>
                <View style={__a3_styles.mediaPickerCopy}>
                  <Text style={__a3_styles.pickerTitle}>Ảnh / Video</Text>
                  <Text style={__a3_styles.pickerSub}>Chọn tối đa 10 tệp từ thư viện</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={__a3Colors.secondaryText} />
              </Pressable>

              {selected.length > 0 && (
                <View style={__a3_styles.previewGrid} onLayout={(event) => setPreviewGridWidth(event.nativeEvent.layout.width)}>
                  {previewItems.map((file, index) => {
                    return (
                      <Pressable
                        key={file.id}
                        onPress={() => openSelectedAt(index)}
                        style={[__a3_styles.thumbWrap, { width: previewTileSize, height: previewTileSize }]}
                      >
                        {file.type === "video" ? (
                          <View style={__a3_styles.videoPreviewPlaceholder}>
                            <Ionicons name="videocam" size={24} color={__a3Colors.primary} />
                            <Text style={__a3_styles.videoPreviewText}>VIDEO</Text>
                          </View>
                        ) : (
                          <Image
                            source={{ uri: file.uri }}
                            style={__a3_styles.thumb}
                            contentFit="cover"
                            transition={0}
                            cachePolicy="memory"
                            recyclingKey={`composer-${file.id}`}
                          />
                        )}
                        {mediaFileStates[file.id]&&<View pointerEvents="none" style={[BLOOM_ABSOLUTE_FILL,{backgroundColor:__a3Colors.surface,alignItems:"center",justifyContent:"center",gap:5}]}>{mediaFileStates[file.id]?.state==="preparing"&&<ActivityIndicator color={__a3Colors.primary}/>}<Text style={{fontSize:11,color:__a3Colors.primaryText,textAlign:"center"}}>{mediaFileStates[file.id]?.message??"Đang chuẩn bị…"}</Text></View>}
                        <Pressable onPress={() => removeSelected(file.id)} style={__a3_styles.removeThumb} hitSlop={6}>
                          <Ionicons name="close" size={13} color={__a3Colors.onPrimary} />
                        </Pressable>
                        {file.type === "video" && (
                          <View style={__a3_styles.videoBadge}>
                            <Ionicons name="play" size={12} color={__a3Colors.onPrimary} />
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}

          {!draftCenter&&(<MomentDraftPanel initialList={draftCenter} uid={user?.uid||""} familyId={activeFamilyId||""} fields={{caption,richBody,audience:timelineAudience,notify:notifyFamily,personIds}} hasAttachments={selected.length>0} attachments={getReadyFiles()??[]} disabled={composerScope.current!==formScope||mediaStatus!=="ready"} onRestore={(v,images)=>{discardRestoredImages(selectedRef.current);setSelected(images);setCaption(v.caption);setRichBody(v.richBody);setTimelineAudience(v.audience);setNotifyFamily(v.notify);setPersonIds(v.personIds);setMemoryPrompt(null);setComposerDirty(true);}}/>)}
          {mediaStatus==="preparing"&&<BloomButton title="Hủy chuẩn bị ảnh/video" variant="outline" onPress={cancelMediaPreparation}/>}
          {mediaStatus==="error"&&<BloomButton title="Thử chuẩn bị lại ảnh/video" variant="outline" onPress={()=>setSelected([...selected])}/>}
          <BloomButton
            title={picking||mediaStatus==="preparing"?"Đang chuẩn bị ảnh/video…":mediaStatus==="error"?"Kiểm tra lại ảnh/video":"Đăng kỷ niệm"}
            keepTextWhileLoading
            isLoading={picking||mediaStatus==="preparing"}
            disabled={picking||mediaStatus!=="ready"||editTask?.status==="running"||(!caption.trim()&&!selected.length)}
            onPress={create}
          />
        </BloomKeyboardScreen>
      </BloomFullScreenFlow>}
    </ScreenContainer>
  );
}

const styles = createBloomStyles(() => StyleSheet.create({
  listRoot: { flex: 1 },
  listContent: { paddingBottom: 164 },
  headerBlock: { marginBottom: 4 },
  headerInset: { paddingHorizontal: 16, paddingTop: 16 },
  feedItemInset: { paddingHorizontal: 16 },
  heroCompose: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.09,
    shadowRadius: 10,
    elevation: 2,
  },
  compose: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 5,
  },
  composePressed: { opacity: 0.76, transform: [{ scale: 0.97 }] },
  familyStrip: { flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 14, padding: 14 },
  promptBlock: { gap: 9, marginBottom: 15 },
  promptHeading: { fontSize: 11, fontWeight: "900", color: COLORS.primaryText, letterSpacing: 0.5 },
  promptSub: { fontSize: 10.5, color: COLORS.secondaryText },
  promptGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  promptChoice: { width: "31%", minHeight: 78, paddingVertical: 10, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, alignItems: "center", justifyContent: "center", gap: 6 },
  promptChoiceActive: { borderColor: COLORS.primary, backgroundColor: COLORS.softSurface },
  promptChoiceText: { color: COLORS.primaryText, fontSize: 11, fontWeight: "800" },
  familyStripIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.iconBackground,
  },
  familyStripCopy: { flex: 1, minWidth: 0 },
  familyStripLabel: { color: COLORS.primary, fontSize: 9.5, fontWeight: "900", letterSpacing: 0.75 },
  familyStripName: { marginTop: 3, color: COLORS.primaryText, fontSize: BLOOM_CARD_TITLE_SIZE, lineHeight: BLOOM_CARD_TITLE_LINE_HEIGHT, fontWeight: "900" },
  emptyWrap: { marginTop: 6, gap: 14, paddingHorizontal: 16 },
  emptyButton: { marginTop: 2 },
  feedGap: { height: SPACING.lg },
  loadingState: { alignItems: "center", paddingHorizontal: 30, paddingVertical: 44 },
  loadingFlower: { width: 52, height: 52, borderRadius: 19, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center" },
  loadingTitle: { marginTop: 13, color: COLORS.primaryText, fontSize: 14.5, fontWeight: "900", textAlign: "center" },
  loadingText: { marginTop: 6, color: COLORS.secondaryText, fontSize: 11.5, lineHeight: 17, textAlign: "center" },
  footerLoading: { paddingVertical: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  footerLoadingText: { color: COLORS.secondaryText, fontSize: 11.5, fontWeight: "700" },
  historyEnd: { paddingVertical: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  historyEndText: { color: COLORS.secondaryText, fontSize: 11.5, fontWeight: "700" },
  footerSpacer: { height: 12 },
  moderationButton: { marginTop: 0, marginBottom: 16, minHeight: 62, borderRadius: 20, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  moderationIcon: { width: 38, height: 38, borderRadius: 14, backgroundColor: COLORS.surface, alignItems: "center", justifyContent: "center" },
  moderationCopy: { flex: 1, minWidth: 0 },
  moderationTitle: { color: COLORS.primaryText, fontSize: BLOOM_CARD_TITLE_SIZE, lineHeight: BLOOM_CARD_TITLE_LINE_HEIGHT, fontWeight: "900" },
  moderationHint: { marginTop: 2, color: COLORS.secondaryText, fontSize: 9.5, lineHeight: 13, fontWeight: "600" },
  moderationSheet: { height: "72%", backgroundColor: COLORS.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24 },
  moderationFullBody: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  moderationPolicy: { color: COLORS.secondaryText, fontSize: 11, lineHeight: 16, fontWeight: "600", marginBottom: 12 },
  hiddenList: { paddingBottom: 18, gap: 10 },
  hiddenListEmpty: { flexGrow: 1, justifyContent: "center", paddingBottom: 30 },
  hiddenPostCard: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.softSurface, borderRadius: 18, padding: 11, flexDirection: "row", alignItems: "center", gap: 10 },
  hiddenPostIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: COLORS.surface, alignItems: "center", justifyContent: "center" },
  hiddenPostCopy: { flex: 1, minWidth: 0 },
  hiddenPostAuthor: { color: COLORS.primaryText, fontSize: 11.5, fontWeight: "900" },
  hiddenPostCaption: { marginTop: 2, color: COLORS.secondaryText, fontSize: 10.5, lineHeight: 14 },
  restoreButton: { minHeight: 38, borderRadius: 13, backgroundColor: COLORS.primary, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  restoreText: { color: COLORS.onPrimary, fontSize: 10.5, fontWeight: "900" },

  overlay: { flex: 1, backgroundColor: COLORS.overlay, justifyContent: "flex-end" },
  editMomentSheet: {
    height: "90%",
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: "hidden",
  },
  editMomentContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 34 },
  sheet: {
    height: "74%",
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: "hidden",
  },
  sheetKeyboard: { flex: 1 },
  sheetContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 30 },
  sheetHandle: { alignSelf: "center", width: 44, height: 5, borderRadius: 999, backgroundColor: COLORS.border, marginBottom: 16 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 15 },
  sheetEyebrow: { color: COLORS.primary, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  sheetTitle: { marginTop: 4, fontSize: 20, fontWeight: "900", color: COLORS.primaryText },
  closeButton: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.softSurface },
  captionField: { marginBottom: SPACING.md },
  timelineTargetBlock: { marginBottom: SPACING.md },
  timelineTargetLabel: { color: COLORS.primary, fontSize: 10, fontWeight: "900", letterSpacing: 0.75 },
  timelineTargetHint: { marginTop: 4, color: COLORS.secondaryText, fontSize: 10.5, lineHeight: 15, fontWeight: "600" },
  notifyFamilyRow: { marginBottom: SPACING.md, minHeight: 72, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, paddingHorizontal: 12, paddingVertical: 11, flexDirection: "row", alignItems: "center", gap: 10 },
  notifyFamilyRowActive: { borderColor: COLORS.focusBorder, backgroundColor: COLORS.surfaceFocus },
  notifyFamilyIcon: { width: 40, height: 40, borderRadius: 15, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center" },
  notifyFamilyIconActive: { backgroundColor: COLORS.primary },
  notifyFamilyCopy: { flex: 1, minWidth: 0 },
  notifyFamilyTitle: { color: COLORS.primaryText, fontSize: 12.5, fontWeight: "900" },
  notifyFamilyHint: { marginTop: 3, color: COLORS.secondaryText, fontSize: 10, lineHeight: 14, fontWeight: "600" },
  timelineTargetRow: { flexDirection: "row", gap: 12, marginTop: 10 },
  timelineTargetChoice: { flex: 1, minHeight: 52, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 5 },
  timelineTargetChoiceActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  timelineTargetChoiceText: { color: COLORS.primaryText, fontSize: 10, fontWeight: "900", textAlign: "center" },
  timelineTargetChoiceTextActive: { color: COLORS.onPrimary },
  personPickerSection: { marginBottom: SPACING.md },
  deepLinkOpening: { ...BLOOM_ABSOLUTE_FILL, zIndex: 40, backgroundColor: COLORS.background, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  deepLinkOpeningCard: { width: "100%", maxWidth: 360, borderRadius: 28, paddingHorizontal: 24, paddingVertical: 26, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.focusBorder, alignItems: "center", shadowColor: COLORS.shadow, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 4 },
  deepLinkOpeningIcon: { width: 60, height: 60, borderRadius: 22, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center", marginBottom: 13 },
  deepLinkOpeningTitle: { color: COLORS.primaryText, fontSize: 17, fontWeight: "900", textAlign: "center" },
  deepLinkOpeningProgress: { marginTop: 13, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  deepLinkOpeningText: { color: COLORS.secondaryText, fontSize: 11, lineHeight: 16, fontWeight: "700" },
  mediaPicker: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    gap: 11,
    alignItems: "center",
    backgroundColor: COLORS.softSurface,
    marginBottom: SPACING.md,
  },
  mediaPickerIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: COLORS.surface, alignItems: "center", justifyContent: "center" },
  mediaPickerCopy: { flex: 1 },
  pickerTitle: { fontWeight: "900", color: COLORS.primaryText, fontSize: 13.5 },
  pickerSub: { fontSize: 11.5, color: COLORS.secondaryText, marginTop: 2 },
  previewGrid: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm, marginBottom: SPACING.lg },
  thumbWrap: { position: "relative", borderRadius: 14, overflow: "hidden", backgroundColor: COLORS.softSurface },
  thumb: { width: "100%", height: "100%" },
  videoPreviewPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: COLORS.surface },
  videoPreviewText: { color: COLORS.primaryText, fontSize: 9.5, fontWeight: "900", letterSpacing: 0.7 },
  removeThumb: { position: "absolute", top: 5, right: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  videoBadge: { position: "absolute", left: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.48)", alignItems: "center", justifyContent: "center" },
}));
