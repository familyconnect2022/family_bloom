import { BLOOM_UI, WEB_SPACE, WEB_TYPE, WEB_LINE } from '../../theme/bloomUiTokens';
import {MomentFieldControl,MomentFieldReaderControl} from "../../features/learning/familyDocument/FamilyEditorScreen";
import { BLOOM_ABSOLUTE_FILL } from "../ui/bloomAbsoluteFill";
import { BloomScaledInput } from '../ui/BloomScaledInput';
import { useBloomThemeRevision , useBloomColorsRevision, useBloomTypographyRevision} from '../../theme/BloomThemeProvider';
import { createBloomStyles } from '../../theme/createBloomStyles';
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import {autoTestController} from "../../services/performance/autoTestController.cjs";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, View, type TextInput,  } from 'react-native';
import { BLOOM_CARD_TITLE_SIZE, BLOOM_CARD_TITLE_LINE_HEIGHT } from "../ui/BloomCardTypography";
import { BloomText as Text } from '../ui/BloomText';
import { cloudinaryAvatarThumbnail, cloudinaryImageThumbnail, cloudinaryVideoThumbnail, useMediaViewer } from "../media/MediaViewerProvider";
import { BloomFullScreenFlow } from "../ui/BloomFullScreenFlow";
import { BloomTextInput } from "../ui/BloomInputComponents";
import { BloomKeyboardScreen } from "../layout/BloomKeyboardScreen";
import { useBloomDialog } from "../ui/BloomDialogProvider";
import { useBloomToast } from "../ui/BloomToast";
import { COLORS } from "../../constants/theme";
import { BLOOM_SUPPER } from "../../constants/bloomSupper";
import { momentsService } from "../../services/moments/momentsService";
import {reactionPlan} from "../../services/moments/reactionMutation.cjs";
import {acquireCommentFlight,isDefiniteCommentFailure} from "../../services/performance/commentDelivery.cjs";
import {createCommentOutbox,dispatchCommentIntent} from "../../services/performance/commentOutbox.cjs";
import {commentOutboxStore} from "../../services/performance/commentOutboxStore";
import {useAuth} from "../../context/AuthContext";
import {getAuth} from "@react-native-firebase/auth";
import type {
  FamilyMember,
  MomentComment,
  MomentMedia,
  MomentPost,
  MomentReaction,
  MomentReactionPageCursor,
  MomentReactionRecord,
} from "../../types";
import { useA3Theme } from '../../appearance3/useAppearance3';
import { useA3LegacyStyles } from '../../appearance3/compatReactiveStyles';


const reactionItems: Array<[MomentReaction, string, string]> = [
  ["like", "👍", "Thích"],
  ["love", "❤️", "Yêu"],
  ["haha", "😂", "Haha"],
  ["wow", "😮", "Wow"],
  ["sad", "😢", "Buồn"],
  ["celebrate", "🎉", "Chúc mừng"],
];

const reactionEmoji = Object.fromEntries(reactionItems.map(([key, emoji]) => [key, emoji])) as Record<MomentReaction, string>;

type LocalComment = MomentComment & { delivery: "sending" | "sent" | "failed" };

const formatTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Vừa xong";
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

function MediaTile({ media, style, remaining, onPress }: { media: MomentMedia; style?: object; remaining?: number; onPress: () => void }) {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  
  const measurement=useRef<((ok:boolean|null)=>void)|undefined>(undefined);
  useEffect(()=>()=>{measurement.current?.(null);},[]);
  const source = media.type === "video"
    ? (media.thumbnailUrl || cloudinaryVideoThumbnail(media.secureUrl))
    : cloudinaryImageThumbnail(media.thumbnailUrl || media.secureUrl);
  return (
    <Pressable onPress={onPress} style={[__a3_styles.mediaTile, style]}>
      {source ? (
        <Image
          source={{ uri: source }}
          onLoadStart={()=>{measurement.current?.(null);measurement.current=autoTestController.beginImage();}}
          onLoad={()=>measurement.current?.(true)}
          onError={()=>measurement.current?.(false)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={media.id}
          transition={80}
        />
      ) : (
        <View style={__a3_styles.videoFallback}><Ionicons name="videocam-outline" size={25} color={__a3Colors.primary} /></View>
      )}
      {media.type === "video" && (
        <View style={__a3_styles.videoOverlay}>
          <Ionicons name="play" size={17} color={__a3Colors.white} />
        </View>
      )}
      {!!remaining && remaining > 0 && (
        <View style={__a3_styles.remainingOverlay}>
          <Text style={__a3_styles.remainingText}>+{remaining}</Text>
        </View>
      )}
    </Pressable>
  );
}

const MomentMediaGrid = React.memo(function MomentMediaGrid({ media, onOpen }: { media: MomentMedia[]; onOpen: (index: number) => void }) {
  const __a3_styles = useA3LegacyStyles(styles);

  
  if (!media.length) return null;
  const visible = media.slice(0, 4);

  if (visible.length === 1) {
    return (
      <View style={__a3_styles.mediaSingle}>
        <MediaTile media={visible[0]} style={__a3_styles.mediaSingleTile} onPress={() => onOpen(0)} />
      </View>
    );
  }

  return (
    <View style={__a3_styles.mediaGrid}>
      {visible.map((item, index) => (
        <MediaTile
          key={item.id}
          media={item}
          style={visible.length === 3 && index === 0 ? __a3_styles.mediaWide : __a3_styles.mediaHalf}
          remaining={index === visible.length - 1 ? Math.max(0, media.length - visible.length) : 0}
          onPress={() => onOpen(index)}
        />
      ))}
    </View>
  );
});

const EMPTY_MEDIA: MomentMedia[] = [];

type ReactionState = Pick<MomentPost, "reactionCounts"> & {reaction: MomentReaction | null};
function createReactionQueue(initial: MomentPost["reactionCounts"],
  idle: () => void, clock: () => number = () => performance.now()) {
  type Client = {
    show: (view: ReactionState) => void;
    write: (desired: MomentReaction | null) => Promise<ReactionState>;
    read: () => Promise<MomentReaction | null>;
  };
  let client: Client;
  let base: ReactionState = {reaction:null, reactionCounts:initial};
  let desired: MomentReaction | null = null;
  let hydrated = false, reading = false, writing = false, dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstPending: number | null = null, lastPending: number | null = null;
  // Same bounded quiet/max window as the accepted Web reaction burst.
  const quietMs = 180, maxMs = 500;
  const observers = new Set<Client>();

  function notify() {
    const view = dirty ? {reaction:desired, reactionCounts:reactionPlan({
      like:0,love:0,haha:0,wow:0,sad:0,celebrate:0,
      ...(base.reactionCounts as Partial<MomentPost["reactionCounts"]>)
    },base.reaction,desired).counts} : base;
    observers.forEach(observer => observer.show(view));
  }
  async function hydrate() {
    if (reading || hydrated || writing || !observers.size) return;
    reading = true;
    try {
      const reaction = await client.read();
      if (hydrated || writing || !observers.size) return;
      base = {...base,reaction};
      hydrated = true;
      if (!dirty) desired = reaction;
      notify();
    } catch { /* A later viewport entry may retry. */ }
    finally { reading = false; }
  }
  function clearTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function clearPending() {
    firstPending = null;
    lastPending = null;
  }
  function schedule() {
    clearTimer();
    if (writing || !dirty) return;
    const now = clock();
    const due = Math.min((lastPending ?? now) + quietMs, (firstPending ?? now) + maxMs);
    timer = setTimeout(flush, Math.max(0, due - now));
  }
  async function flush() {
    clearTimer();
    if (writing || !dirty) return;
    writing = true;
    const sent = desired;
    clearPending();
    try {
      base = await client.write(sent);
      hydrated = true;
      // The exact ACK, rather than a possibly stale cache, settles matching intent.
      dirty = desired !== base.reaction;
    } catch {
      // Preserve the known rollback behavior; never replay an obsolete toggle.
      if (sent === desired) {
        desired = base.reaction;
        dirty = false;
      }
    }
    writing = false;
    if (!dirty) clearPending();
    notify();
    if (dirty) {
      // A newer tap during an ACK must still get its remaining quiet window.
      // Ordinary row removal retains the existing last-intent flush contract.
      if (!observers.size) await flush();
      else schedule();
    } else if (!observers.size) idle();
    else if (!hydrated) void hydrate();
  }
  return {
    subscribe(observer: Client) {
      client = observer;
      observers.add(observer);
      notify();
      return () => {
        observers.delete(observer);
        if (observers.size) {
          observers.forEach(active => { client = active; });
          return;
        }
        if (dirty) void flush();
        else if (!writing) idle();
      };
    },
    hydrate,
    counts(reactionCounts: MomentPost["reactionCounts"]) {
      if (writing) return;
      base = {...base,reactionCounts};
      notify();
    },
    tap(kind: MomentReaction) {
      desired = desired === kind ? null : kind;
      dirty = true;
      notify();
      const now = clock();
      firstPending ??= now;
      lastPending = now;
      schedule();
    },
  };
}
const reactionQueues = new Map<string, ReturnType<typeof createReactionQueue>>();
// A native transaction cannot be cancelled on a genuine scope remount.
const reactionPhysicalFlights = new Set<string>();

function MomentCardComponent({
  post,
  familyId,
  currentUid,
  currentName,
  currentAvatarUrl,
  onCommentFocus,
  onCommentScrollLockChange,
  memberByUid,
  realtimeEnabled = true,
  canModerate = false,
  linkedPersons = [],
  onEditRequest,
}: {
  post: MomentPost;
  familyId: string;
  currentUid: string;
  currentName: string;
  currentAvatarUrl?: string;
  onCommentFocus?: (input: TextInput | null) => void;
  onCommentScrollLockChange?: (locked: boolean) => void;
  memberByUid?: Map<string, FamilyMember>;
  realtimeEnabled?: boolean;
  canModerate?: boolean;
  linkedPersons?: Array<{ id: string; name: string }>;
  onEditRequest?: (post: MomentPost) => void;
}) {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  
  const [comments, setComments] = useState<MomentComment[]>([]);
  const [olderComments, setOlderComments] = useState<MomentComment[]>([]);
  const [pendingComments, setPendingComments] = useState<LocalComment[]>([]);
  const commentFlights=useRef(new Set<string>());
  const {user,activeFamilyId,activeMembership,profileStatus,membershipStatus,singleSessionStatus,learningSessionEpoch}=useAuth();
  const canComment=!!learningSessionEpoch&&user?.uid===currentUid&&activeFamilyId===familyId&&profileStatus==="ready"&&membershipStatus==="ready"&&(singleSessionStatus==="active"||singleSessionStatus==="off");
  const outbox=useMemo(()=>createCommentOutbox(commentOutboxStore,{uid:currentUid,familyId,postId:post.id}),[currentUid,familyId,post.id]);
  const commentReadScope=JSON.stringify([learningSessionEpoch,activeMembership?.role,activeMembership?.joinedAt??null]);
  const commentScope=useRef({outbox,canComment,learningSessionEpoch,commentReadScope,mounted:true});
  commentScope.current={...commentScope.current,outbox,canComment,learningSessionEpoch,commentReadScope};
  useEffect(()=>{commentScope.current.mounted=true;return()=>{commentScope.current.mounted=false;};},[]);
  useEffect(()=>{setPendingComments([]);},[outbox,learningSessionEpoch]);
  const commentIdentity=useRef({name:currentName,avatar:currentAvatarUrl});commentIdentity.current={name:currentName,avatar:currentAvatarUrl};
  const [comment, setComment] = useState("");
  const [myReaction, setMyReaction] = useState<MomentReaction | null>(null);
  const [reactionCounts, setReactionCounts] = useState(post.reactionCounts || {} as Record<MomentReaction, number>);
  const [showComments, setShowComments] = useState(false);
  const [commentViewportHeight, setCommentViewportHeight] = useState(0);
  const [commentContentHeight, setCommentContentHeight] = useState(0);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [reactionDetailVisible, setReactionDetailVisible] = useState(false);
  const [reactionRecords, setReactionRecords] = useState<MomentReactionRecord[]>([]);
  const [reactionCursor, setReactionCursor] = useState<MomentReactionPageCursor | null>(null);
  const [reactionHasMore, setReactionHasMore] = useState(false);
  const [reactionLoading, setReactionLoading] = useState(false);
  const [olderCommentsLoading, setOlderCommentsLoading] = useState(false);
  const [olderCommentsExhausted, setOlderCommentsExhausted] = useState(false);
  const [reactionFilter, setReactionFilter] = useState<MomentReaction | null>(null);
  const [postMenuVisible, setPostMenuVisible] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [editRichBody,setEditRichBody]=useState<string|null>(post.richBody??null);
  const editBaseline = useRef(post);
  const [postActionBusy, setPostActionBusy] = useState(false);
  const commentInputRef = useRef<React.ElementRef<typeof BloomScaledInput>>(null);
  const postMenuMountedRef = useRef(false);
  const editFlowMountedRef = useRef(false);
  const reactionPickerMountedRef = useRef(false);
  const reactionDetailMountedRef = useRef(false);
  if (postMenuVisible) postMenuMountedRef.current = true;
  if (editVisible) editFlowMountedRef.current = true;
  if (showReactionPicker) reactionPickerMountedRef.current = true;
  if (reactionDetailVisible) reactionDetailMountedRef.current = true;
  const router = useRouter();
  const { openMediaViewer } = useMediaViewer();
  const { confirm, inform } = useBloomDialog();
  const { showToast } = useBloomToast();

  const openMediaAt = useCallback((index: number) => {
    const media = post.media || EMPTY_MEDIA;
    openMediaViewer({
      items: media.map((item) => ({
        id: item.id,
        type: item.type,
        uri: item.secureUrl,
        thumbnailUri: item.thumbnailUrl || null,
        caption: post.caption || null,
      })),
      initialIndex: index,
      title: post.authorName,
    });
  }, [openMediaViewer, post.media, post.caption, post.authorName]);

  const isOwner = post.authorUid === currentUid;
  const canManagePost = isOwner || canModerate;

  const saveOwnEdit = async () => {
    if (!isOwner || postActionBusy) return;
    setPostActionBusy(true);
    try {
      await momentsService.updateOwnCaption(familyId, post.id, editCaption, editBaseline.current,editRichBody);
      setEditVisible(false);
      setPostMenuVisible(false);
    } catch (error) {
      void inform({ title: "Chưa sửa được 🌷", message: (error as {code?:string})?.code === 'PUBLISH_EDIT_CONFLICT' ? "Kỷ niệm đã được sửa ở thiết bị khác. Bloom giữ nội dung bạn đang soạn và không ghi đè bài mới." : "Bloom chưa lưu được thay đổi. Bạn thử lại nhé.", icon: "create-outline" });
    } finally {
      setPostActionBusy(false);
    }
  };

  const requestCloseInlineEdit = () => {
    if (postActionBusy) return;
    if (editCaption === post.caption && editRichBody === (post.richBody??null)) {
      setEditVisible(false);
      return;
    }
    void confirm({
      eyebrow: "CHỈNH KỶ NIỆM",
      title: "Bỏ lời vừa sửa?",
      message: "Lời kỷ niệm cũ vẫn được giữ nguyên nếu bạn quay lại bây giờ.",
      icon: "create-outline",
      cancelLabel: "Sửa tiếp",
      confirmLabel: "Bỏ thay đổi",
      destructive: true,
    }).then((discard) => {
      if (!discard) return;
      setEditCaption(post.caption);setEditRichBody(post.richBody??null);
      setEditVisible(false);
    });
  };

  const confirmDeleteOwnPost = () => {
    if (!isOwner || postActionBusy) return;
    setPostMenuVisible(false);
    void confirm({
      eyebrow: "KỶ NIỆM CỦA NHÀ",
      title: "Xóa khoảnh khắc?",
      message: "Khoảnh khắc sẽ rời khỏi trang Kỷ niệm của gia đình.",
      icon: "trash-outline",
      cancelLabel: "Giữ lại",
      confirmLabel: "Xóa",
      destructive: true,
    }).then((accepted) => {
      if (!accepted) return;
      setPostActionBusy(true);
      void momentsService.delete(familyId, post.id)
        .catch(() => showToast({ type: "error", title: "Chưa xóa được", message: "Bạn thử lại sau nhé.", duration: 2800 }))
        .finally(() => setPostActionBusy(false));
    });
  };

  const hideFromMemories = async () => {
    if (!canModerate || postActionBusy) return;
    setPostActionBusy(true);
    try {
      await momentsService.setModerationStatus(familyId, post.id, "hidden");
      setPostMenuVisible(false);
    } catch {
      void inform({ title: "Chưa ẩn được bài", message: "Quyền kiểm duyệt hoặc kết nối chưa sẵn sàng.", icon: "eye-off-outline" });
    } finally {
      setPostActionBusy(false);
    }
  };

  useEffect(()=>{
    if(!showComments||!realtimeEnabled||!canComment)return;
    let live=true;
    void outbox.restore().then(rows=>{
      if(!live||!commentScope.current.canComment||commentScope.current.outbox!==outbox||commentScope.current.learningSessionEpoch!==learningSessionEpoch||getAuth().currentUser?.uid!==currentUid)return;
      const identity=commentIdentity.current;
      setPendingComments(list=>[...list,...rows.filter(r=>!list.some(p=>p.id===r.id)).map(r=>({id:r.id,postId:post.id,authorUid:currentUid,authorName:identity.name,...(identity.avatar?{authorAvatarUrl:identity.avatar}:{}),text:r.text,createdAt:new Date(r.createdAt).toISOString(),updatedAt:new Date(r.createdAt).toISOString(),delivery:"failed" as const}))]);
    }).catch(()=>{if(live)showToast({type:"error",title:"Không đọc được bình luận chờ gửi",message:"Dữ liệu trên thiết bị chưa sẵn sàng.",duration:2800});});
    return()=>{live=false;};
  },[showComments,realtimeEnabled,canComment,outbox,currentUid,post.id,learningSessionEpoch]);

  // Comments are lazy and visibility-aware: only an expanded card that is
  // actually inside the FlatList viewability window owns a listener. Offscreen
  // cards keep their last tiny snapshot but release Firestore immediately.
  useEffect(() => {
    if (!showComments || !realtimeEnabled || !canComment) return;
    let live=true;
    const current=()=>live&&commentScope.current.canComment&&commentScope.current.outbox===outbox&&commentScope.current.commentReadScope===commentReadScope&&getAuth().currentUser?.uid===currentUid;
    const stop=momentsService.listComments(familyId,post.id,rows=>{if(current())setComments(rows);},undefined,server=>{
      if(!current())return;
      void outbox.reconcileConfirmed(server).then(ids=>{
        if(current())setPendingComments(local=>local.filter(p=>!ids.includes(p.id)&&!server.some(c=>c.id===p.id&&c.authorUid===p.authorUid&&c.text===p.text)));
      }).catch(()=>{if(current())showToast({type:"error",title:"Chưa dọn được bình luận đã xác nhận",message:"Dữ liệu đang chờ được giữ an toàn.",duration:2800});});
    },commentReadScope);
    return()=>{live=false;stop();};
  }, [familyId,post.id,realtimeEnabled,showComments,canComment,outbox,learningSessionEpoch,currentUid,commentReadScope]);

  const reactionKey = JSON.stringify([familyId, post.id, currentUid, commentReadScope]);
  const reactionResource = JSON.stringify([familyId, post.id, currentUid]);
  const reactionQueue = useRef<ReturnType<typeof createReactionQueue> | null>(null);
  useEffect(() => {
    setMyReaction(null);
    setReactionCounts(post.reactionCounts);
    if (!canComment) return;
    let queue = reactionQueues.get(reactionKey);
    if (!queue) {
      queue = createReactionQueue(post.reactionCounts, () => reactionQueues.delete(reactionKey));
      reactionQueues.set(reactionKey,queue);
    }
    reactionQueue.current = queue;
    const authorized = () => commentScope.current.canComment &&
      commentScope.current.outbox === outbox && commentScope.current.commentReadScope === commentReadScope &&
      getAuth().currentUser?.uid === currentUid;
    const unsubscribe = queue.subscribe({
      async write(desired) {
        if (!authorized()) throw Error("AUTH_CHANGED");
        if (reactionPhysicalFlights.has(reactionResource)) throw Error("REACTION_IN_FLIGHT");
        reactionPhysicalFlights.add(reactionResource);
        try {
          const result = await momentsService.setReaction(familyId, post.id, currentUid, desired);
          if (!authorized()) throw Error("AUTH_CHANGED");
          return result;
        } finally {
          reactionPhysicalFlights.delete(reactionResource);
        }
      },
      async read() {
        if (!authorized()) throw Error("AUTH_CHANGED");
        const result = await momentsService.getMyReaction(familyId, post.id, currentUid);
        if (!authorized()) throw Error("AUTH_CHANGED");
        return result?.reaction ?? null;
      },
      show(view) {
        if (!authorized()) return;
        setMyReaction(view.reaction);
        setReactionCounts(view.reactionCounts);
      },
    });
    return () => {
      reactionQueue.current = null;
      unsubscribe();
    };
  }, [reactionKey, canComment]);

  useEffect(() => {
    reactionQueue.current?.counts(post.reactionCounts);
  }, [post.reactionCounts, post.updatedAt]);

  useEffect(() => {
    if (!realtimeEnabled || !canComment) return;
    const timer = setTimeout(() => void reactionQueue.current?.hydrate(),180);
    return () => clearTimeout(timer);
  }, [reactionKey, canComment, realtimeEnabled]);



  const reactionCount = useMemo(
    () => Object.values(reactionCounts || {}).reduce((sum, value) => sum + value, 0),
    [reactionCounts],
  );

  const activeReactionIcons = useMemo(
    () => reactionItems
      .map(([reaction, emoji]) => ({ reaction, emoji, count: reactionCounts?.[reaction] || 0 }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
    [reactionCounts],
  );

  const quickReactions = useMemo(() => {
    const preferred: MomentReaction[] = ["love", "haha", "like"];
    if (myReaction && !preferred.includes(myReaction)) preferred.unshift(myReaction);
    return preferred.slice(0, 3);
  }, [myReaction]);

  const visibleComments = useMemo(() => {
    // A restored optimistic row must never replace the server projection.
    const merged = [...pendingComments, ...olderComments, ...comments];
    const byId = new Map(merged.map((item) => [item.id, item]));
    return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [comments, olderComments, pendingComments]);

  const hasOlderComments = !olderCommentsExhausted && Math.max(0, (post.commentCount || 0) - comments.length - olderComments.length) > 0;
  const commentCanScroll = commentContentHeight > commentViewportHeight + 4;

  const loadOlderComments = async () => {
    if (olderCommentsLoading || !hasOlderComments) return;
    const beforeCreatedAt = olderComments[olderComments.length - 1]?.createdAt || comments[comments.length - 1]?.createdAt;
    if (!beforeCreatedAt) return;
    setOlderCommentsLoading(true);
    try {
      const page = await momentsService.listOlderComments(familyId, post.id, beforeCreatedAt);
      setOlderComments((current) => {
        const merged = [...page.items, ...current];
        return Array.from(new Map(merged.map((item) => [item.id, item])).values())
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
      if (!page.hasMore || page.items.length === 0) setOlderCommentsExhausted(true);
    } finally {
      setOlderCommentsLoading(false);
    }
  };

  const filteredReactionRecords = useMemo(
    () => reactionFilter ? reactionRecords.filter((item) => item.reaction === reactionFilter) : reactionRecords,
    [reactionFilter, reactionRecords],
  );

  const react = (reaction: MomentReaction) => {
    if (canComment) reactionQueue.current?.tap(reaction);
    setShowReactionPicker(false);
  };

  const submitOptimisticComment = async (item: LocalComment,fresh=false) => {
    if(!canComment||item.authorUid!==currentUid||item.postId!==post.id||!acquireCommentFlight(commentFlights.current,item.id))return;
    setPendingComments(current=>current.map(entry=>entry.id===item.id?{...entry,delivery:"sending"}:entry));
    const intent={id:item.id,text:item.text,createdAt:Date.parse(item.createdAt)};
    const current=()=>commentScope.current.mounted&&commentScope.current.outbox===outbox&&commentScope.current.canComment&&commentScope.current.learningSessionEpoch===learningSessionEpoch&&getAuth().currentUser?.uid===currentUid;
    try {
      const result=await dispatchCommentIntent(outbox,intent,()=>momentsService.addCommentWithId(
        familyId,post.id,item.id,{uid:currentUid,displayName:currentName,avatarUrl:currentAvatarUrl},item.text
      ),current);
      if(!current())return;
      // Keep it visible until the lazy realtime listener sees the exact reserved id.
      setPendingComments((current) => current.map((entry) => entry.id === item.id ? { ...entry, delivery: result.status==="acked"?"sent":"failed" } : entry));
    } catch(error) {
      if(!current())return;
      if(fresh&&isDefiniteCommentFailure(error)){
        try{await outbox.settle(intent);}catch{if(current())setPendingComments(list=>list.map(entry=>entry.id===item.id?{...entry,delivery:"failed"}:entry));return;}
        if(!current())return;
        setPendingComments(current=>current.filter(entry=>entry.id!==item.id));
        showToast({type:"error",title:"Không gửi được bình luận",message:"Đã hoàn tác bình luận chưa được gửi.",duration:2800});
      }else setPendingComments((current) => current.map((entry) => entry.id === item.id ? { ...entry, delivery: "failed" } : entry));
    }finally{commentFlights.current.delete(item.id);}
  };

  const sendComment = () => {
    const clean = comment.trim();
    if (!clean||!canComment) return;
    const id = momentsService.reserveCommentId(familyId, post.id);
    const optimistic: LocalComment = {
      id,
      postId: post.id,
      authorUid: currentUid,
      authorName: currentName,
      ...(currentAvatarUrl ? { authorAvatarUrl: currentAvatarUrl } : {}),
      text: clean,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      delivery: "sending",
    };
    setComment("");
    setShowComments(true);
    setPendingComments((current) => [...current, optimistic]);
    void submitOptimisticComment(optimistic,true);
  };

  const retryComment = (item: LocalComment) => {
    const sending = { ...item, delivery: "sending" as const };
    void submitOptimisticComment(sending);
  };

  const loadReactionPage = async (reset = false) => {
    if (reactionLoading) return;
    setReactionLoading(true);
    try {
      const page = await momentsService.listReactionsPage(
        familyId,
        post.id,
        reset ? null : reactionCursor,
      );
      setReactionRecords((current) => {
        const next = reset ? page.items : [...current, ...page.items];
        return Array.from(new Map(next.map((item) => [item.uid, item])).values());
      });
      setReactionCursor(page.cursor);
      setReactionHasMore(page.hasMore);
    } finally {
      setReactionLoading(false);
    }
  };

  const openReactionDetails = () => {
    if (!reactionCount) return;
    setReactionFilter(null);
    setReactionRecords([]);
    setReactionCursor(null);
    setReactionHasMore(false);
    setReactionDetailVisible(true);
    void loadReactionPage(true);
  };

  const reactionPerson = (record: MomentReactionRecord) => {
    if (record.uid === currentUid) {
      return { displayName: `${currentName} · Bạn`, avatarUrl: currentAvatarUrl || null };
    }
    const member = memberByUid?.get(record.uid);
    return {
      displayName: member?.shortName || member?.displayName || "Thành viên trong nhà",
      avatarUrl: member?.avatarUrl || null,
    };
  };

  return (
    <View style={__a3_styles.card}>
      <View style={__a3_styles.header}>
        <Pressable
          onPress={() => router.push(`/member/${post.authorUid}` as never)}
          style={({ pressed }) => [__a3_styles.authorPress, pressed && __a3_styles.authorPressPressed]}
        >
          <View style={__a3_styles.avatar}>
            {post.authorAvatarUrl ? (
              <Image source={{ uri: cloudinaryAvatarThumbnail(post.authorAvatarUrl, 128) }} style={__a3_styles.avatarImg} contentFit="cover" cachePolicy="memory-disk" recyclingKey={`author-${post.authorUid}`} />
            ) : (
              <Text style={__a3_styles.initial}>{post.authorName.slice(0, 1).toUpperCase()}</Text>
            )}
          </View>
          <View style={__a3_styles.headerCopy}>
            <Text style={__a3_styles.author}>{post.authorName}</Text>
            <View style={__a3_styles.metaRow}>
              <Text style={__a3_styles.time}>{formatTime(post.createdAt)}</Text>
              <View style={__a3_styles.dot} />
              <Ionicons name="people" size={12} color={__a3Colors.secondaryText} />
              <Text style={__a3_styles.visibility}>Gia đình</Text>
            </View>
          </View>
        </Pressable>
        {canManagePost ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tùy chọn bài đăng"
            onPress={() => { setEditCaption(post.caption);setEditRichBody(post.richBody??null); setPostMenuVisible(true); }}
            style={({ pressed }) => [__a3_styles.moreButton, pressed && __a3_styles.reactionPressed]}
          >
            <Ionicons name="ellipsis-horizontal" size={19} color={__a3Colors.secondaryText} />
          </Pressable>
        ) : <View style={__a3_styles.moreButtonPlaceholder} />}
      </View>

      {!!post.caption && <Text style={__a3_styles.caption}>{post.caption}</Text>}
      <MomentFieldReaderControl caption={post.caption} richBody={post.richBody}/>
      {!!linkedPersons.length && (
        <View style={__a3_styles.personLinks}>
          <View style={__a3_styles.personLinksLabel}>
            <Ionicons name="leaf-outline" size={13} color={__a3Colors.primary} />
            <Text style={__a3_styles.personLinksLabelText}>Có trong kỷ niệm</Text>
          </View>
          <View style={__a3_styles.personLinksWrap}>
            {linkedPersons.slice(0, 6).map((linkedPerson) => (
              <Pressable
                key={linkedPerson.id}
                onPress={() => router.push({
                  pathname: "/family-graph",
                  params: { focusPersonId: linkedPerson.id, detailPersonId: linkedPerson.id },
                } as never)}
                style={({ pressed }) => [__a3_styles.personLinkChip, pressed && __a3_styles.reactionPressed]}
              >
                <Ionicons name="person-outline" size={12} color={__a3Colors.primary} />
                <Text style={__a3_styles.personLinkText} numberOfLines={1}>{linkedPerson.name}</Text>
              </Pressable>
            ))}
            {linkedPersons.length > 6 && (
              <View style={__a3_styles.personLinkMore}>
                <Text style={__a3_styles.personLinkMoreText}>+{linkedPersons.length - 6}</Text>
              </View>
            )}
          </View>
        </View>
      )}
      <MomentMediaGrid media={post.media || EMPTY_MEDIA} onOpen={openMediaAt} />

      <View style={__a3_styles.stats}>
        <Pressable onPress={openReactionDetails} disabled={!reactionCount} style={__a3_styles.statLeft} hitSlop={6}>
          {activeReactionIcons.length > 0 ? (
            <View style={__a3_styles.statEmojiStack}>
              {activeReactionIcons.map((item, index) => (
                <View key={item.reaction} style={[__a3_styles.statEmoji, index > 0 && __a3_styles.statEmojiOverlap]}>
                  <Text style={__a3_styles.statEmojiText}>{item.emoji}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={__a3_styles.statEmoji}>
              <Ionicons name="heart-outline" size={12} color={__a3Colors.primary} />
            </View>
          )}
          <Text style={__a3_styles.statsText}>{reactionCount ? `${reactionCount} cảm xúc` : "Hãy là người đầu tiên thả cảm xúc"}</Text>
        </Pressable>
        <Pressable onPress={() => setShowComments((current) => !current)} hitSlop={7}>
          <Text style={[__a3_styles.statsText, (post.commentCount || 0) > 0 && __a3_styles.statsCommentsActive]}>{post.commentCount || 0} bình luận</Text>
        </Pressable>
      </View>

      <View style={__a3_styles.actionArea}>
        <View style={__a3_styles.reactionRow}>
          {quickReactions.map((reaction) => (
            <Pressable
              key={reaction}
              onPress={() => react(reaction)}
              style={({ pressed }) => [__a3_styles.reactionButton, myReaction === reaction && __a3_styles.reactionActive, pressed && __a3_styles.reactionPressed]}
            >
              <Text style={__a3_styles.reactionEmoji}>{reactionEmoji[reaction]}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityLabel="Mở thêm cảm xúc"
            onPress={() => setShowReactionPicker(true)}
            style={({ pressed }) => [__a3_styles.reactionMoreButton, pressed && __a3_styles.reactionPressed]}
          >
            <Ionicons name="happy-outline" size={18} color={__a3Colors.primaryText} />
            <Ionicons name="add" size={10} color={__a3Colors.primary} style={__a3_styles.reactionMorePlus} />
          </Pressable>
        </View>
        {!showComments && (
          <Pressable onPress={() => setShowComments(true)} style={({ pressed }) => [__a3_styles.commentToggle, pressed && __a3_styles.reactionPressed]}>
            <Ionicons name="chatbubble-outline" size={17} color={__a3Colors.primaryText} />
            <Text style={__a3_styles.commentToggleText}>
              {(post.commentCount || 0) > 0 ? "Mở lời thương" : "Bình luận"}
            </Text>
          </Pressable>
        )}
      </View>

      {showComments && (
        <View style={__a3_styles.comments}>
          {visibleComments.length ? (
            <>
              <ScrollView
                style={__a3_styles.commentViewport}
                contentContainerStyle={__a3_styles.commentViewportContent}
                nestedScrollEnabled
                scrollEnabled={commentCanScroll}
                onLayout={(event) => setCommentViewportHeight(event.nativeEvent.layout.height)}
                onContentSizeChange={(_width, height) => setCommentContentHeight(height)}
                onTouchStart={() => {
                  if (commentCanScroll) onCommentScrollLockChange?.(true);
                }}
                onTouchEnd={() => onCommentScrollLockChange?.(false)}
                onTouchCancel={() => onCommentScrollLockChange?.(false)}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {visibleComments.map((item) => {
                  const local = comments.some(entry=>entry.id===item.id)||olderComments.some(entry=>entry.id===item.id)?undefined:pendingComments.find((entry) => entry.id === item.id);
                  return (
                    <View key={item.id} style={[__a3_styles.comment, local?.delivery === "sending" && __a3_styles.commentSending]}>
                      <Pressable
                        onPress={() => router.push(`/member/${item.authorUid}` as never)}
                        style={({ pressed }) => [__a3_styles.commentAvatar, pressed && __a3_styles.authorPressPressed]}
                      >
                        {item.authorAvatarUrl ? (
                          <Image source={{ uri: cloudinaryAvatarThumbnail(item.authorAvatarUrl, 64) }} style={__a3_styles.commentAvatarImage} contentFit="cover" cachePolicy="memory-disk" recyclingKey={`comment-${item.id}`} />
                        ) : (
                          <Text style={__a3_styles.commentInitial}>{item.authorName.slice(0, 1).toUpperCase()}</Text>
                        )}
                      </Pressable>
                      <View style={[__a3_styles.commentBubble, local?.delivery === "failed" && __a3_styles.commentBubbleFailed]}>
                        <Text style={__a3_styles.commentAuthor}>{item.authorName}</Text>
                        <Text style={__a3_styles.commentText}>{item.text}</Text>
                        {local?.delivery === "sending" && <Text style={__a3_styles.commentDelivery}>Đang gửi vào nhà…</Text>}
                        {local?.delivery === "sent" && <Text style={__a3_styles.commentDelivery}>Đã gửi 🌸</Text>}
                        {local?.delivery === "failed" && (
                          <Pressable onPress={() => retryComment(local)} style={__a3_styles.commentRetry}>
                            <Ionicons name="refresh" size={12} color={__a3Colors.destructive} />
                            <Text style={__a3_styles.commentRetryText}>Chưa gửi được · chạm để thử lại</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
              {hasOlderComments && (
                <Pressable
                  disabled={olderCommentsLoading}
                  onPress={() => void loadOlderComments()}
                  style={({ pressed }) => [__a3_styles.moreCommentsButton, __a3_styles.moreCommentsAfterViewport, pressed && __a3_styles.reactionPressed]}
                >
                  {olderCommentsLoading ? (
                    <ActivityIndicator size="small" color={__a3Colors.primary} />
                  ) : (
                    <Ionicons name="flower-outline" size={15} color={__a3Colors.primary} />
                  )}
                  <Text style={__a3_styles.moreCommentsText}>Mở thêm lời thương 🌷</Text>
                </Pressable>
              )}
            </>
          ) : (
            <Text style={__a3_styles.noCommentText}>Chưa có bình luận nào. Gửi một lời nhỏ cho khoảnh khắc này nhé 🌷</Text>
          )}

          <View style={__a3_styles.commentInput}>
            <BloomTextInput
              ref={commentInputRef}
              value={comment}
              onChangeText={setComment}
              onFocus={() => onCommentFocus?.(commentInputRef.current)}
              placeholder="Viết một lời thật thương…"
              variant="embedded"
              containerStyle={__a3_styles.commentBloomField}
              inputStyle={__a3_styles.commentTextInput}
              returnKeyType="send"
              onSubmitEditing={sendComment}
            />
            <Pressable
              disabled={!comment.trim()}
              onPress={sendComment}
              style={({ pressed }) => [__a3_styles.sendButton, !comment.trim() && __a3_styles.sendButtonDisabled, pressed && __a3_styles.reactionPressed]}
            >
              <Ionicons name="arrow-up" size={19} color={comment.trim() ? __a3Colors.white : __a3Colors.secondaryText} />
            </Pressable>
          </View>
        </View>
      )}

      {postMenuMountedRef.current && <Modal visible={postMenuVisible} transparent animationType="fade" onRequestClose={() => setPostMenuVisible(false)}>
        {postMenuVisible && <Pressable style={__a3_styles.postMenuBackdrop} onPress={() => setPostMenuVisible(false)}>
          <Pressable style={__a3_styles.postMenuSheet} onPress={(event) => event.stopPropagation()}>
            <View style={__a3_styles.sheetHandle} />
            <Text style={__a3_styles.postMenuTitle}>Khoảnh khắc này</Text>
            {isOwner && (
              <Pressable
                style={__a3_styles.postMenuAction}
                onPress={() => {
                  setPostMenuVisible(false);
                  if (onEditRequest) onEditRequest(post);
                  else { editBaseline.current=post; setEditCaption(post.caption);setEditRichBody(post.richBody??null); setEditVisible(true); }
                }}
              >
                <Ionicons name="create-outline" size={20} color={__a3Colors.primary} />
                <Text style={__a3_styles.postMenuActionText}>Sửa lời kỷ niệm của tôi</Text>
              </Pressable>
            )}
            {isOwner && (
              <Pressable style={__a3_styles.postMenuAction} onPress={confirmDeleteOwnPost}>
                <Ionicons name="trash-outline" size={20} color={__a3Colors.destructive} />
                <Text style={[__a3_styles.postMenuActionText, { color: __a3Colors.destructive }]}>Xóa bài đăng của tôi</Text>
              </Pressable>
            )}
            {canModerate && (
              <Pressable style={__a3_styles.postMenuAction} onPress={() => void hideFromMemories()}>
                <Ionicons name="eye-off-outline" size={20} color={__a3Colors.secondaryText} />
                <View style={{ flex: 1 }}>
                  <Text style={__a3_styles.postMenuActionText}>Không cho hiện trên trang Kỷ niệm</Text>
                  <Text style={__a3_styles.postMenuHint}>Người quản lý nhà chỉ có thể ẩn khỏi trang Kỷ niệm, còn lời bạn đã viết vẫn được giữ nguyên.</Text>
                </View>
              </Pressable>
            )}
          </Pressable>
        </Pressable>}
      </Modal>}

      {editFlowMountedRef.current && <BloomFullScreenFlow
        visible={editVisible}
        eyebrow="SỬA KỶ NIỆM"
        title="Viết lại theo cách bạn muốn nhớ"
        subtitle="Một vài chữ thôi cũng đủ để khoảnh khắc này ở lại thật đúng với cảm xúc của bạn."
        variant="moment"
        onBack={requestCloseInlineEdit}
        backDisabled={postActionBusy}
      >
        {editVisible && <BloomKeyboardScreen contentContainerStyle={__a3_styles.inlineEditPage}>
          {!editRichBody?<BloomTextInput
            label="Lời của khoảnh khắc"
            value={editCaption}
            onChangeText={setEditCaption}
            placeholder="Viết lại lời bạn muốn lưu giữ…"
            multiline
            inputStyle={__a3_styles.editCaptionInput}
            helperText="Cứ viết như cách bạn sẽ kể lại khoảnh khắc này cho người thân sau này."
          />:<Text>{editCaption}</Text>}
          <MomentFieldControl caption={editCaption} richBody={editRichBody} disabled={postActionBusy} onChange={v=>{setEditCaption(v.caption);setEditRichBody(v.richBody);}}/>
          <Pressable
            disabled={postActionBusy}
            onPress={() => void saveOwnEdit()}
            style={({ pressed }) => [__a3_styles.editSaveButton, pressed && __a3_styles.reactionPressed, postActionBusy && { opacity: 0.55 }]}
          >
            {postActionBusy ? <ActivityIndicator size="small" color={__a3Colors.white} /> : <Ionicons name="checkmark" size={18} color={__a3Colors.white} />}
            <Text style={__a3_styles.editSaveText}>Lưu thay đổi</Text>
          </Pressable>
        </BloomKeyboardScreen>}
      </BloomFullScreenFlow>}

      {reactionPickerMountedRef.current && <Modal visible={showReactionPicker} transparent animationType="fade" onRequestClose={() => setShowReactionPicker(false)}>
        {showReactionPicker && <Pressable style={__a3_styles.pickerBackdrop} onPress={() => setShowReactionPicker(false)}>
          <Pressable style={__a3_styles.pickerSheet} onPress={(event) => event.stopPropagation()}>
            <View style={__a3_styles.sheetHandle} />
            <Text style={__a3_styles.pickerSheetEyebrow}>MỘT CHÚT CẢM XÚC</Text>
            <Text style={__a3_styles.pickerSheetTitle}>Bạn đang thấy thế nào? 🌷</Text>
            <View style={__a3_styles.pickerGrid}>
              {reactionItems.map(([reaction, emoji, label]) => (
                <Pressable
                  key={reaction}
                  onPress={() => react(reaction)}
                  style={({ pressed }) => [
                    __a3_styles.pickerReaction,
                    myReaction === reaction && __a3_styles.pickerReactionActive,
                    pressed && __a3_styles.reactionPressed,
                  ]}
                >
                  <Text style={__a3_styles.pickerEmoji}>{emoji}</Text>
                  <Text style={__a3_styles.pickerLabel}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>}
      </Modal>}

      {reactionDetailMountedRef.current && <Modal visible={reactionDetailVisible} transparent animationType="fade" onRequestClose={() => setReactionDetailVisible(false)}>
        {reactionDetailVisible && <Pressable style={__a3_styles.modalBackdrop} onPress={() => setReactionDetailVisible(false)}>
          <Pressable style={__a3_styles.reactionSheet} onPress={(event) => event.stopPropagation()}>
            <View style={__a3_styles.sheetHandle} />
            <View style={__a3_styles.reactionSheetHeader}>
              <View>
                <Text style={__a3_styles.reactionSheetEyebrow}>CẢM XÚC CỦA NHÀ</Text>
                <Text style={__a3_styles.reactionSheetTitle}>{reactionCount} lượt thương mến</Text>
              </View>
              <Pressable onPress={() => setReactionDetailVisible(false)} style={__a3_styles.sheetClose}>
                <Ionicons name="close" size={20} color={__a3Colors.primaryText} />
              </Pressable>
            </View>

            <View style={__a3_styles.reactionFilters}>
              <Pressable onPress={() => setReactionFilter(null)} style={[__a3_styles.reactionFilterChip, !reactionFilter && __a3_styles.reactionFilterChipActive]}>
                <Text style={[__a3_styles.reactionFilterText, !reactionFilter && __a3_styles.reactionFilterTextActive]}>Tất cả {reactionCount}</Text>
              </Pressable>
              {reactionItems.filter(([reaction]) => (reactionCounts?.[reaction] || 0) > 0).map(([reaction, emoji]) => (
                <Pressable key={reaction} onPress={() => setReactionFilter(reaction)} style={[__a3_styles.reactionFilterChip, reactionFilter === reaction && __a3_styles.reactionFilterChipActive]}>
                  <Text style={__a3_styles.reactionFilterEmoji}>{emoji}</Text>
                  <Text style={[__a3_styles.reactionFilterText, reactionFilter === reaction && __a3_styles.reactionFilterTextActive]}>{reactionCounts?.[reaction] || 0}</Text>
                </Pressable>
              ))}
            </View>

            {reactionLoading && !reactionRecords.length ? (
              <View style={__a3_styles.reactionLoading}>
                <ActivityIndicator color={__a3Colors.primary} />
                <Text style={__a3_styles.reactionLoadingText}>Bloom đang mở những lời thương…</Text>
              </View>
            ) : (
              <FlatList
                data={filteredReactionRecords}
                keyExtractor={(item) => item.uid}
                style={__a3_styles.reactionPeopleList}
                contentContainerStyle={__a3_styles.reactionPeopleContent}
                renderItem={({ item }) => {
                  const person = reactionPerson(item);
                  return (
                    <Pressable
                      onPress={() => {
                        setReactionDetailVisible(false);
                        router.push(`/member/${item.uid}` as never);
                      }}
                      style={({ pressed }) => [__a3_styles.reactionPersonRow, pressed && __a3_styles.authorPressPressed]}
                    >
                      <View style={__a3_styles.reactionPersonAvatar}>
                        {person.avatarUrl ? (
                          <Image source={{ uri: cloudinaryAvatarThumbnail(person.avatarUrl, 64) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                        ) : (
                          <Text style={__a3_styles.reactionPersonInitial}>{person.displayName.slice(0, 1).toUpperCase()}</Text>
                        )}
                      </View>
                      <Text style={__a3_styles.reactionPersonName} numberOfLines={1}>{person.displayName}</Text>
                      <Text style={__a3_styles.reactionPersonEmoji}>{reactionEmoji[item.reaction]}</Text>
                      <Ionicons name="chevron-forward" size={15} color={__a3Colors.secondaryText} />
                    </Pressable>
                  );
                }}
                ListEmptyComponent={<Text style={__a3_styles.reactionEmpty}>Chưa thấy cảm xúc này trong phần đã tải.</Text>}
                ListFooterComponent={reactionHasMore ? (
                  <Pressable disabled={reactionLoading} onPress={() => void loadReactionPage(false)} style={__a3_styles.loadMoreReactions}>
                    {reactionLoading ? <ActivityIndicator size="small" color={__a3Colors.primary} /> : <Text style={__a3_styles.loadMoreReactionsText}>Xem thêm</Text>}
                  </Pressable>
                ) : <View style={{ height: 8 }} />}
              />
            )}
          </Pressable>
        </Pressable>}
      </Modal>}
    </View>
  );
}

const sameLinkedPersons = (
  left: Array<{ id: string; name: string }> = [],
  right: Array<{ id: string; name: string }> = [],
) => left.length === right.length
  && left.every((person, index) => person.id === right[index]?.id && person.name === right[index]?.name);

export const MomentCard = React.memo(
  MomentCardComponent,
  (previous, next) =>
    previous.familyId === next.familyId
    && previous.currentUid === next.currentUid
    && previous.currentName === next.currentName
    && previous.currentAvatarUrl === next.currentAvatarUrl
    && previous.memberByUid === next.memberByUid
    && previous.realtimeEnabled === next.realtimeEnabled
    && previous.canModerate === next.canModerate
    && previous.onEditRequest === next.onEditRequest
    && previous.post.id === next.post.id
    && previous.post.updatedAt === next.post.updatedAt
    && sameLinkedPersons(previous.linkedPersons, next.linkedPersons),
);

const styles = createBloomStyles(() => StyleSheet.create({
  card: {
    backgroundColor: BLOOM_SUPPER.surface.card,
    borderRadius: BLOOM_UI.card.momentRadius,
    borderWidth: 1,
    borderColor: BLOOM_SUPPER.border.card,
    overflow: "hidden",
    shadowColor: BLOOM_SUPPER.shadow.color,
    shadowOffset: { width: 0, height: BLOOM_SUPPER.shadow.y },
    shadowOpacity: BLOOM_SUPPER.shadow.opacity,
    shadowRadius: BLOOM_SUPPER.shadow.radius,
    elevation: BLOOM_SUPPER.shadow.elevation,
  },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: BLOOM_UI.layout.cardPadding, paddingTop: WEB_SPACE.md, paddingBottom: WEB_SPACE.sm, gap: BLOOM_UI.layout.rowGap },
  authorPress: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  authorPressPressed: { opacity: 0.72 },
  avatar: { width: 45, height: 45, borderRadius: 18, backgroundColor: COLORS.accentBg, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%", height: "100%" },
  initial: { fontWeight: "900", color: COLORS.primaryText, fontSize: 17 },
  headerCopy: { flex: 1, minWidth: 0 },
  author: { fontSize: BLOOM_CARD_TITLE_SIZE, lineHeight: BLOOM_CARD_TITLE_LINE_HEIGHT, fontWeight: "900", color: COLORS.primaryText },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  time: { fontSize: 11.5, color: COLORS.secondaryText },
  dot: { width: 3, height: 3, borderRadius: 2, backgroundColor: COLORS.secondaryText, opacity: 0.6 },
  visibility: { fontSize: 11, color: COLORS.secondaryText },
  moreButtonPlaceholder: { width: 38, height: 38 },
  moreButton: { width: 35, height: 35, borderRadius: 13, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center" },
  caption: { paddingHorizontal: BLOOM_UI.layout.cardPadding, paddingBottom: WEB_SPACE.md, fontSize: WEB_TYPE.body, lineHeight: WEB_LINE.body, color: COLORS.primaryText },
  mediaSingle: { paddingHorizontal: 10 },
  mediaSingleTile: { width: "100%", height: 320, borderRadius: 18 },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 10 },
  mediaTile: { overflow: "hidden", backgroundColor: COLORS.softSurface, borderRadius: 14 },
  mediaHalf: { width: "49%", height: 184 },
  mediaWide: { width: "100%", height: 230 },
  videoFallback: { ...BLOOM_ABSOLUTE_FILL, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.softSurface },
  videoOverlay: { position: "absolute", left: 10, bottom: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(0,0,0,0.46)", alignItems: "center", justifyContent: "center" },
  remainingOverlay: { ...BLOOM_ABSOLUTE_FILL, backgroundColor: "rgba(44,27,34,0.48)", alignItems: "center", justifyContent: "center" },
  remainingText: { color: COLORS.white, fontSize: 28, fontWeight: "900" },
  personLinks: { paddingHorizontal: 16, paddingBottom: 14, marginTop: 10, gap: 7 },
  personLinksLabel: { flexDirection: "row", alignItems: "center", gap: 5 },
  personLinksLabelText: { color: COLORS.secondaryText, fontSize: 10.5, fontWeight: "800" },
  personLinksWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  personLinkChip: { maxWidth: "72%", minHeight: 30, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.softSurface, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9 },
  personLinkText: { flexShrink: 1, color: COLORS.primaryText, fontSize: 10.5, fontWeight: "800" },
  personLinkMore: { minWidth: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center" },
  personLinkMoreText: { color: COLORS.primary, fontSize: 10.5, fontWeight: "900" },
  stats: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  statLeft: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 7 },
  statEmojiStack: { flexDirection: "row", alignItems: "center", paddingRight: 2 },
  statEmoji: { width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.accentBg, borderWidth: 1, borderColor: COLORS.white, alignItems: "center", justifyContent: "center" },
  statEmojiOverlap: { marginLeft: -6 },
  statEmojiText: { fontSize: 11 },
  statsText: { fontSize: 11.5, color: COLORS.secondaryText },
  statsCommentsActive: { fontWeight: "900", color: COLORS.primary, backgroundColor: COLORS.softSurface, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, overflow: "hidden" },
  postMenuBackdrop: { flex: 1, backgroundColor: BLOOM_SUPPER.modal.backdrop, justifyContent: "flex-end" },
  postMenuSheet: { backgroundColor: BLOOM_SUPPER.surface.card, borderTopLeftRadius: BLOOM_SUPPER.radius.modal, borderTopRightRadius: BLOOM_SUPPER.radius.modal, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28, gap: 8 },
  editSheet: { backgroundColor: BLOOM_SUPPER.surface.card, borderTopLeftRadius: BLOOM_SUPPER.radius.modal, borderTopRightRadius: BLOOM_SUPPER.radius.modal, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 },
  postMenuTitle: { color: COLORS.primaryText, fontSize: 18, fontWeight: "900", marginBottom: 8 },
  postMenuAction: { minHeight: 54, borderRadius: 18, backgroundColor: COLORS.softSurface, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  postMenuActionText: { color: COLORS.primaryText, fontSize: 13, fontWeight: "800" },
  postMenuHint: { marginTop: 2, color: COLORS.secondaryText, fontSize: 10.5, lineHeight: 15, fontWeight: "600" },
  inlineEditPage: { flex: 1, paddingHorizontal: 20, paddingTop: 20, gap: 14, backgroundColor: COLORS.background },
  editCaptionInput: { minHeight: 120, maxHeight: 220, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.primaryText, fontSize: 14, lineHeight: 20, textAlignVertical: "top", backgroundColor: COLORS.softSurface },
  editSaveButton: { marginTop: 14, height: 50, borderRadius: 18, backgroundColor: COLORS.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  editSaveText: { color: COLORS.white, fontSize: 13, fontWeight: "900" },

  pickerBackdrop: { flex: 1, backgroundColor: BLOOM_SUPPER.modal.backdrop, justifyContent: "flex-end" },
  pickerSheet: { backgroundColor: BLOOM_SUPPER.surface.card, borderTopLeftRadius: BLOOM_SUPPER.radius.modal, borderTopRightRadius: BLOOM_SUPPER.radius.modal, paddingTop: 9, paddingHorizontal: 18, paddingBottom: 26 },
  pickerSheetEyebrow: { color: COLORS.primary, fontSize: 9.5, fontWeight: "900", letterSpacing: 0.8 },
  pickerSheetTitle: { marginTop: 4, marginBottom: 15, color: COLORS.primaryText, fontSize: 20, fontWeight: "900" },
  pickerGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pickerReaction: { width: "31.5%", minHeight: 78, alignItems: "center", justifyContent: "center", paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  pickerReactionActive: { backgroundColor: COLORS.accentBg, borderColor: COLORS.border },
  pickerEmoji: { fontSize: 25 },
  pickerLabel: { marginTop: 5, fontSize: 10, color: COLORS.secondaryText, fontWeight: "800" },
  actionArea: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 10, gap: 10 },
  reactionRow: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, padding: 4, borderRadius: 16, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  reactionButton: { width: 38, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  reactionMoreButton: { width: 38, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.softSurface },
  reactionMorePlus: { position: "absolute", right: 6, bottom: 6 },
  reactionActive: { backgroundColor: COLORS.accentBg, borderColor: COLORS.border },
  reactionPressed: { opacity: 0.62, transform: [{ scale: 0.97 }] },
  reactionEmoji: { fontSize: 18 },
  commentToggle: { minHeight: BLOOM_UI.button.compact, borderRadius: BLOOM_UI.button.radius, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: WEB_SPACE.xs, backgroundColor: COLORS.softSurface },
  commentToggleText: { color: COLORS.primaryText, fontSize: 12.5, fontWeight: "800" },
  comments: { padding: 13, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.surface },
  commentViewport: { maxHeight: 272 },
  commentViewportContent: { paddingBottom: 2 },
  moreCommentsButton: { minHeight: 38, marginBottom: 5, borderRadius: 13, backgroundColor: COLORS.softSurface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  moreCommentsAfterViewport: { marginTop: 7, marginBottom: 0 },
  moreCommentsText: { color: COLORS.primaryText, fontSize: 11, fontWeight: "900" },
  comment: { flexDirection: "row", alignItems: "flex-start", gap: 9, paddingVertical: 5 },
  commentSending: { opacity: 0.82 },
  commentAvatar: { width: 31, height: 31, borderRadius: 12, overflow: "hidden", backgroundColor: COLORS.accentBg, alignItems: "center", justifyContent: "center" },
  commentAvatarImage: { width: "100%", height: "100%" },
  commentInitial: { color: COLORS.primaryText, fontSize: 11, fontWeight: "900" },
  commentBubble: { flex: 1, backgroundColor: COLORS.surface, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 11, paddingVertical: 8 },
  commentBubbleFailed: { borderColor: COLORS.border, backgroundColor: COLORS.surface },
  commentAuthor: { fontWeight: "900", fontSize: 11.5, color: COLORS.primaryText },
  commentText: { marginTop: 3, fontSize: 12.5, lineHeight: 17, color: COLORS.primaryText },
  commentDelivery: { marginTop: 5, color: COLORS.primary, fontSize: 9.5, fontWeight: "800" },
  commentRetry: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 4 },
  commentRetryText: { color: COLORS.destructive, fontSize: 9.5, fontWeight: "800" },
  noCommentText: { color: COLORS.secondaryText, fontSize: 11.5, lineHeight: 17, textAlign: "center", paddingVertical: 6 },
  commentInput: {
    marginTop: 12,
    minHeight: 56,
    backgroundColor: BLOOM_SUPPER.surface.soft,
    borderRadius: 22,
    paddingLeft: 8,
    paddingRight: 7,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: BLOOM_SUPPER.border.card,
    shadowColor: BLOOM_SUPPER.shadow.color,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 1,
  },
  commentBloomField: { flex: 1, marginBottom: 0 },
  commentTextInput: {
    flex: 1,
    minHeight: 42,
    color: COLORS.primaryText,
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 4,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 17,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.20,
    shadowRadius: 8,
    elevation: 2,
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.softSurface,
    shadowOpacity: 0,
    elevation: 0,
  },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(65,39,49,0.34)", justifyContent: "flex-end" },
  reactionSheet: { height: "62%", backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 9, paddingHorizontal: 18, paddingBottom: 22 },
  sheetHandle: { width: 44, height: 5, borderRadius: 99, backgroundColor: COLORS.border, alignSelf: "center", marginBottom: 15 },
  reactionSheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  reactionSheetEyebrow: { color: COLORS.primary, fontSize: 9.5, fontWeight: "900", letterSpacing: 0.8 },
  reactionSheetTitle: { marginTop: 4, color: COLORS.primaryText, fontSize: 20, fontWeight: "900" },
  sheetClose: { width: 38, height: 38, borderRadius: 14, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center" },
  reactionFilters: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 14, marginBottom: 10 },
  reactionFilterChip: { minHeight: 34, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, borderColor: COLORS.border, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: COLORS.surface },
  reactionFilterChipActive: { backgroundColor: COLORS.accentBg, borderColor: COLORS.border },
  reactionFilterEmoji: { fontSize: 14 },
  reactionFilterText: { color: COLORS.secondaryText, fontSize: 10.5, fontWeight: "800" },
  reactionFilterTextActive: { color: COLORS.primaryText },
  reactionLoading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  reactionLoadingText: { color: COLORS.secondaryText, fontSize: 11.5, fontWeight: "700" },
  reactionPeopleList: { flex: 1 },
  reactionPeopleContent: { paddingBottom: 12 },
  reactionPersonRow: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  reactionPersonAvatar: { width: 38, height: 38, borderRadius: 14, backgroundColor: COLORS.accentBg, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  reactionPersonInitial: { color: COLORS.primaryText, fontSize: 13, fontWeight: "900" },
  reactionPersonName: { flex: 1, color: COLORS.primaryText, fontSize: 13, fontWeight: "800" },
  reactionPersonEmoji: { fontSize: 20 },
  reactionEmpty: { color: COLORS.secondaryText, textAlign: "center", paddingVertical: 28, fontSize: 11.5 },
  loadMoreReactions: { minHeight: 42, marginTop: 10, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: COLORS.softSurface },
  loadMoreReactionsText: { color: COLORS.primaryText, fontSize: 11.5, fontWeight: "900" },
}));
