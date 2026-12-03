import { useBloomThemeRevision , useBloomColorsRevision, useBloomTypographyRevision} from '../../theme/BloomThemeProvider';
import { createBloomStyles } from '../../theme/createBloomStyles';
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, SectionList, StyleSheet, View, TextInput, type ViewToken } from 'react-native';
import { BloomText as Text } from '../../components/ui/BloomText';
import { ScreenContainer } from "../../components/layout/ScreenContainer";
import { EventCard } from "../../components/events/EventCard";
import { MomentCard } from "../../components/moments/MomentCard";
import { BloomPill, BloomStickyHeader } from "../../components/ui/BloomPageComponents";
import { COLORS } from "../../constants/theme";
import { isPerformanceTestAccount, isVerifiedDeveloperAccount } from "../../constants/performanceTest";
import { useAuth } from "../../context/AuthContext";
import { performanceTestService } from "../../services/performance/performanceTestService";
import {
  generateSyntheticEvents,
  generateSyntheticMembers,
  generateSyntheticMemoryBook,
  generateSyntheticMoments,
  generateSyntheticTimeline,
  type SyntheticMemoryBookItem,
} from "../../services/performance/syntheticAppData";
import { buildMomentTimelineSections, type MomentTimelineRow } from "../../utils/timelineSections";
import { useA3Theme } from '../../appearance3/useAppearance3';
import { useA3LegacyStyles } from '../../appearance3/compatReactiveStyles';


import {createPerformanceRows,type PerformanceRow} from "../../features/learning/performanceGarden.cjs";
import {categoryGroups} from "../../features/learning/articleCategories.cjs";
import {normalize} from "../../features/learning/articleCatalogSession.cjs";

type StressKind = "articles" | "moments" | "timeline" | "events" | "memorybook";
const safeKind = (value?: string): StressKind => value === "articles" || value === "timeline" || value === "events" || value === "memorybook" ? value : "moments";
const safeCount = (value?: string) => Math.max(10, Math.min(500, Number(value) || 100));

const kindTitle: Record<StressKind, string> = {
  articles: "Vườn tri thức",
  moments: "Khoảnh khắc",
  timeline: "Dòng thời gian",
  events: "Lịch & sự kiện",
  memorybook: "Kỷ yếu Bloom",
};

// Use bundled static assets for visual stress rows. Keeping these sources local to
// the screen avoids a runtime dependency on a named helper export while still
// exercising real image decode/render work without network or Cloudinary.
const STRESS_MEDIA_SOURCES = [
  require("../../../assets/images/login-family-icon.png"),
  require("../../../assets/images/icon.png"),
  require("../../../assets/images/tutorial-web.png"),
  require("../../../assets/images/logo-glow.png"),
] as const;

const stressMediaSourceAt = (index: number) =>
  STRESS_MEDIA_SOURCES[Math.abs(index) % STRESS_MEDIA_SOURCES.length];

function TimelineStressRow({ item }: { item: MomentTimelineRow }) {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  
  const moment = item.moment;
  const visible = Math.min(5, moment.media.length);
  return (
    <View style={__a3_styles.timelineRow}>
      <View style={__a3_styles.railColumn}><View style={__a3_styles.railDot} /><View style={__a3_styles.rail} /></View>
      <View style={__a3_styles.timelineCopy}>
        <Text style={__a3_styles.dateText}>{new Date(moment.createdAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "long" })}</Text>
        <Text style={__a3_styles.timelineTitle}>{moment.caption}</Text>
        {!!visible && (
          <View style={__a3_styles.mediaStack}>
            {Array.from({ length: visible }, (_, index) => (
              <View key={index} style={[__a3_styles.mediaCircle, index > 0 && __a3_styles.mediaOverlap]}>
                <Image source={stressMediaSourceAt(index)} style={StyleSheet.absoluteFill} contentFit="cover" />
                {moment.media[index]?.type === "video" && <View style={__a3_styles.playBadge}><Ionicons name="play" size={8} color={__a3Colors.white} /></View>}
              </View>
            ))}
            {moment.media.length > visible && <View style={[__a3_styles.mediaMore, __a3_styles.mediaOverlap]}><Text style={__a3_styles.mediaMoreText}>+{moment.media.length - visible}</Text></View>}
          </View>
        )}
      </View>
    </View>
  );
}

function BookStressRow({ item }: { item: SyntheticMemoryBookItem }) {
  const __a3_styles = useA3LegacyStyles(styles);

  
  
  return (
    <View style={__a3_styles.bookPage}>
      <Image source={stressMediaSourceAt(Number(item.id.split("-").pop()) || 0)} style={__a3_styles.bookImage} contentFit="cover" />
      <Text style={__a3_styles.bookDate}>{new Date(item.createdAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "long", year: "numeric" })}</Text>
      <Text style={__a3_styles.bookTitle}>{item.title}</Text>
      <Text style={__a3_styles.bookMeta}>{item.authorName} · {item.mediaCount} ảnh/video</Text>
    </View>
  );
}

export default function PerformanceDataTestScreen() {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; count?: string }>();
  const kind = safeKind(Array.isArray(params.kind) ? params.kind[0] : params.kind);
  const rawCount = safeCount(Array.isArray(params.count) ? params.count[0] : params.count);
  const count = kind==="articles" ? ([100,150,200].includes(rawCount)?rawCount:150) : rawCount;
  const [articleStatus,setArticleStatus]=useState<"all"|"draft"|"published">("all");
  const [articleQuery,setArticleQuery]=useState("");
  const { user } = useAuth();
  const allowed = isPerformanceTestAccount(user?.email) && isVerifiedDeveloperAccount(user);
  const listRef = useRef<FlatList<any> | SectionList<any>>(null);
  const screenStartedAt = useRef(Date.now());
  const firstViewableRecorded = useRef(false);
  const firstPaintRecorded = useRef(false);
  const initialTraceFinished = useRef(false);
  const jumpSequenceRef = useRef(0);
  const jumpAttemptRef = useRef<{
    id: number;
    startedAt: number;
    onMeasured?: () => void;
    completed: boolean;
    completionTimer: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  const [gateReady, setGateReady] = useState(false);
  const kindRef = useRef(kind);
  kindRef.current = kind;


  const handleBack = useCallback(() => router.back(), [router]);

  // IMPORTANT: generating data during render is fine, but publishing metrics is not.
  // The previous harness emitted to PerformanceTestScreen from inside useMemo(),
  // which caused React's "setState while rendering a different component" warning.
  const datasetBuild = useMemo(() => {
    const startedAt = Date.now();
    if (!allowed) return { data: [] as any[], durationMs: 0, startedAt };
    const data = kind === "articles" ? createPerformanceRows(count as 100|150|200,categoryGroups).map(r=>({...r,id:r.draftId})) : kind === "moments" ? generateSyntheticMoments(count)
      : kind === "events" ? generateSyntheticEvents(count)
      : kind === "timeline" ? generateSyntheticTimeline(count)
      : generateSyntheticMemoryBook(count);
    return { data, durationMs: Date.now() - startedAt, startedAt };
  }, [allowed, count, kind]);
  const dataset = datasetBuild.data;
  const articleIndex=useMemo(()=>kind==="articles"?(dataset as (PerformanceRow&{id:string})[]).map(row=>({row,title:normalize(row.title)})):[],[dataset,kind]);
  const articleRows=useMemo(()=>{const q=normalize(articleQuery);return articleIndex.filter(({row:r,title})=>(articleStatus==="all"||(articleStatus==="published"?r.published:!r.published))&&(!q||title.includes(q))).map(v=>v.row);},[articleIndex,articleStatus,articleQuery]);

  const members = useMemo(() => generateSyntheticMembers(24), []);
  const memberByUid = useMemo(() => new Map(members.map((item) => [item.uid, item])), [members]);
  const timelineBuild = useMemo(() => {
    if (kind !== "timeline") return { sections: [], durationMs: 0 };
    const started = Date.now();
    const sections = buildMomentTimelineSections(dataset as import("../../types/moments").MomentPost[]);
    return { sections, durationMs: Date.now() - started };
  }, [dataset, kind]);
  const timelineSections = timelineBuild.sections;

  useEffect(() => {
    if (!allowed) return;
    performanceTestService.recordMetric(
      "Stress synthetic generate",
      datasetBuild.durationMs,
      "ms",
      `${kindTitle[kind]} · ${count} mục · RAM only`,
    );
    if (kind === "timeline") {
      performanceTestService.recordMetric(
        "Timeline section/group",
        timelineBuild.durationMs,
        "ms",
        `${count} kỷ niệm · production projection`,
      );
    }
  }, [allowed, count, datasetBuild.durationMs, kind, timelineBuild.durationMs]);

  const finishInitialTraceIfReady = useCallback(() => {
    if (initialTraceFinished.current || !firstPaintRecorded.current || !firstViewableRecorded.current) return;
    initialTraceFinished.current = true;
    performanceTestService.mark("app_stress_test", "initial_render_ready");
    performanceTestService.finish("app_stress_test");
    setGateReady(true);
  }, []);

  const finishTraceRef = useRef(finishInitialTraceIfReady);
  finishTraceRef.current = finishInitialTraceIfReady;
  const generatedAtRef = useRef(datasetBuild.startedAt);
  generatedAtRef.current = datasetBuild.startedAt;

  useEffect(() => {
    if (!allowed) {
      router.replace("/settings" as never);
      return;
    }
    screenStartedAt.current = Date.now();
    firstViewableRecorded.current = false;
    firstPaintRecorded.current = false;
    initialTraceFinished.current = false;
    setGateReady(false);
    const target = `${kindTitle[kind]} · ${count}`;
    performanceTestService.start("app_stress_test", target);
    performanceTestService.mark("app_stress_test", "data_ready");
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (firstPaintRecorded.current) return;
        firstPaintRecorded.current = true;
        const elapsed = Date.now() - screenStartedAt.current;
        performanceTestService.mark("app_stress_test", "first_painted_frame");
        performanceTestService.recordMetric("Stress first painted frame", elapsed, "ms", target);
        finishTraceRef.current();
      });
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame) cancelAnimationFrame(secondFrame);
      if (!initialTraceFinished.current) performanceTestService.finish("app_stress_test", "cancelled");
    };
  }, [allowed, count, kind, router]);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (firstViewableRecorded.current || !viewableItems.length) return;
    const visibleRows = viewableItems.filter((token) => {
      const value = token.item as any;
      return kindRef.current === "timeline" ? !!value?.moment?.id : !!value?.id;
    });
    if (!visibleRows.length) return;
    firstViewableRecorded.current = true;
    performanceTestService.recordMetric(
      "Stress first viewable callback",
      visibleRows.length,
      "mục",
      `${Date.now() - generatedAtRef.current}ms từ lúc tạo dataset · callback đầu tiên, không phải toàn bộ visible window`,
    );
    performanceTestService.mark("app_stress_test", "initial_batch_visible");
    finishTraceRef.current();
  }).current;

  const completeJumpMeasurement = useCallback((jumpId: number, mode: "direct" | "fallback") => {
    const pending = jumpAttemptRef.current;
    if (!pending || pending.id !== jumpId || pending.completed) return;
    pending.completed = true;
    if (pending.completionTimer) clearTimeout(pending.completionTimer);
    pending.completionTimer = null;

    requestAnimationFrame(() => requestAnimationFrame(() => {
      const current = jumpAttemptRef.current;
      if (!current || current.id !== jumpId) return;
      const elapsed = Date.now() - current.startedAt;
      performanceTestService.recordMetric(
        "Stress jump to end → frame",
        elapsed,
        "ms",
        `${kindTitle[kind]} · ${count}`,
      );
      if (mode === "fallback") {
        performanceTestService.recordMetric(
          "Stress timeline scroll fallback",
          1,
          "lần",
          `${kindTitle[kind]} · ${count} · VirtualizedList chưa đo đủ item`,
        );
      }
      const callback = current.onMeasured;
      jumpAttemptRef.current = null;
      callback?.();
    }));
  }, [count, kind]);

  const handleTimelineScrollToIndexFailed = useCallback((info: { averageItemLength: number; highestMeasuredFrameIndex: number; index: number }) => {
    const pending = jumpAttemptRef.current;
    if (!pending || pending.completed) return;
    if (pending.completionTimer) clearTimeout(pending.completionTimer);
    pending.completionTimer = null;

    // SectionList.scrollToLocation delegates to VirtualizedList.scrollToIndex.
    // For a synthetic long list the target row is often still offscreen and
    // unmeasured. React Native requires this failure handler in that case.
    // Fall back to a large pixel offset on the underlying virtualized list;
    // native scrolling clamps it to the content end without needing row layout.
    const ref = listRef.current as any;
    let fallbackIssued = false;
    try {
      if (typeof ref?.scrollToOffset === "function") {
        ref.scrollToOffset({ offset: 10_000_000, animated: false });
        fallbackIssued = true;
      }
    } catch {
      fallbackIssued = false;
    }

    if (!fallbackIssued) {
      try {
        const responder = ref?.getScrollResponder?.();
        if (typeof responder?.scrollTo === "function") {
          const measuredFloor = Math.max(info.index, info.highestMeasuredFrameIndex + 1);
          const estimatedOffset = Math.max(10_000, info.averageItemLength * measuredFloor * 2);
          responder.scrollTo({ y: estimatedOffset, animated: false });
          fallbackIssued = true;
        }
      } catch {
        fallbackIssued = false;
      }
    }

    // Never let an unmeasured synthetic row crash the whole gate. The fallback
    // itself is recorded so the report still tells us this path was needed.
    completeJumpMeasurement(pending.id, "fallback");
  }, [completeJumpMeasurement]);

  const jumpToEnd = useCallback((onMeasured?: () => void) => {
    performanceTestService.recordUiPress(`Stress scroll end: ${kind}`);
    const startedAt = Date.now();
    const jumpId = ++jumpSequenceRef.current;
    jumpAttemptRef.current = {
      id: jumpId,
      startedAt,
      onMeasured,
      completed: false,
      completionTimer: null,
    };

    const ref = listRef.current as any;
    try {
      if (kind === "timeline") {
        const sectionIndex = Math.max(0, timelineSections.length - 1);
        const itemIndex = Math.max(0, (timelineSections[sectionIndex]?.data.length ?? 1) - 1);
        ref?.scrollToLocation?.({ sectionIndex, itemIndex, animated: false, viewPosition: 1 });
        const pending = jumpAttemptRef.current;
        if (pending?.id === jumpId && !pending.completed) {
          // onScrollToIndexFailed fires synchronously for an unmeasured target.
          // If it did not fire, allow layout/scroll to settle before measuring.
          pending.completionTimer = setTimeout(() => completeJumpMeasurement(jumpId, "direct"), 80);
        }
      } else {
        ref?.scrollToEnd?.({ animated: false });
        completeJumpMeasurement(jumpId, "direct");
      }
    } catch {
      if (kind === "timeline") {
        handleTimelineScrollToIndexFailed({ averageItemLength: 120, highestMeasuredFrameIndex: 0, index: count });
      } else {
        completeJumpMeasurement(jumpId, "fallback");
      }
    }
  }, [completeJumpMeasurement, count, handleTimelineScrollToIndexFailed, kind, timelineSections]);



  useEffect(() => () => {
    const pending = jumpAttemptRef.current;
    if (pending?.completionTimer) clearTimeout(pending.completionTimer);
    jumpAttemptRef.current = null;
  }, []);

  if (!allowed) return null;

  const header = (
    <View style={__a3_styles.headerBlock}>
      <Text style={__a3_styles.testIntro}>Dữ liệu giả chỉ dùng để đo render và cuộn; không tạo bài, sự kiện hay tệp trên tài khoản thật.</Text>
      {kind==="articles"&&<View style={{gap:8,marginBottom:12}}><View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{(["all","draft","published"] as const).map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:articleStatus===v}} onPress={()=>{const t=Date.now();setArticleStatus(v);requestAnimationFrame(()=>requestAnimationFrame(()=>performanceTestService.recordMetric("Garden filter to frame",Date.now()-t,"ms",v)));}} style={{padding:10,borderRadius:10,borderWidth:1,borderColor:__a3Colors.primary,backgroundColor:__a3Colors.surface}}><Text style={{color:__a3Colors.primaryText,fontWeight:articleStatus===v?"800":"400"}}>{v==="all"?"Tất cả":v==="draft"?"Bản nháp":"Đã đăng"}</Text></Pressable>)}</View><TextInput accessibilityLabel="Tìm bài giả lập" value={articleQuery} onChangeText={setArticleQuery} placeholder="Tìm bài giả lập" placeholderTextColor={__a3Colors.secondaryText} style={{padding:10,borderWidth:1,borderColor:__a3Colors.primary,color:__a3Colors.primaryText,borderRadius:10}}/><Text style={{color:__a3Colors.secondaryText}}>{articleRows.length} / {count} bài · RAM only</Text></View>}
      <View style={__a3_styles.pills}>
        <BloomPill icon="hardware-chip-outline" label={`${count} mục`} />
        <BloomPill icon="cloud-offline-outline" label="Không ghi Firebase" />
      </View>
      <Pressable onPress={() => jumpToEnd()} style={({ pressed }) => [__a3_styles.jumpButton, pressed && { opacity: 0.7 }]}>
        <Ionicons name="arrow-down-circle-outline" size={18} color={__a3Colors.primaryText} />
        <Text style={__a3_styles.jumpText}>Nhảy xuống cuối để đo cuộn dài</Text>
      </Pressable>
    </View>
  );

  if (kind === "timeline") {
    return <ScreenContainer>
      <BloomStickyHeader title={`${kindTitle[kind]} · ${count}`} subtitle="Phase 10 · RAM only" onBack={handleBack} />
      <SectionList
        ref={listRef as any}
        sections={timelineSections}
        keyExtractor={(item, index) => item?.moment?.id ?? `timeline-row-${index}`}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => <Text style={__a3_styles.sectionHeader}>{section.showYear ? `${section.year} · ` : ""}Tháng {section.month}</Text>}
        renderItem={({ item }) => item?.moment ? <TimelineStressRow item={item} /> : null}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={80}
        windowSize={7}
        removeClippedSubviews
        onViewableItemsChanged={onViewableItemsChanged}
        onScrollToIndexFailed={handleTimelineScrollToIndexFailed}
        contentContainerStyle={__a3_styles.content}
      />
    </ScreenContainer>;
  }

  return <ScreenContainer>
    <BloomStickyHeader title={`${kindTitle[kind]} · ${count}`} subtitle="Phase 10 · RAM only" onBack={handleBack} />
    <FlatList
      ref={listRef as any}
      data={kind==="articles"?articleRows:dataset as any[]}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => kind === "articles" ? (<View style={__a3_styles.bookPage}>{item.coverMediaId&&<Image source={stressMediaSourceAt(item.n)} style={__a3_styles.bookImage} contentFit="cover"/>}<Text style={__a3_styles.bookTitle}>{item.title}</Text><Text style={__a3_styles.bookMeta}>{item.categoryTitle} · {item.published?"Đã đăng":"Bản nháp"}</Text></View>) : kind === "moments" ? (
        <View style={__a3_styles.itemGap}>
          <MomentCard
            post={item}
            familyId="stress-family"
            currentUid="stress-viewer"
            currentName="Người kiểm thử"
            memberByUid={memberByUid}
            realtimeEnabled={false}
            canModerate={false}
            linkedPersons={[]}
          />
        </View>
      ) : kind === "events" ? (
        <View style={__a3_styles.itemGap}><EventCard event={item} memberByUid={memberByUid} /></View>
      ) : (
        <BookStressRow item={item} />
      )}
      initialNumToRender={kind === "moments" ? 3 : 7}
      maxToRenderPerBatch={kind === "moments" ? 3 : 7}
      updateCellsBatchingPeriod={80}
      windowSize={5}
      removeClippedSubviews
      onViewableItemsChanged={onViewableItemsChanged}
      contentContainerStyle={__a3_styles.content}
    />
  </ScreenContainer>;
}

const styles = createBloomStyles(() => StyleSheet.create({
  content: { paddingBottom: 40 },
  headerBlock: { paddingBottom: 18 },
  testIntro: { color: COLORS.secondaryText, fontSize: 12, lineHeight: 18, fontWeight: "600", marginBottom: 12 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  jumpButton: { minHeight: 46, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14 },
  jumpText: { color: COLORS.primaryText, fontSize: 12, fontWeight: "900" },
  itemGap: { marginBottom: 12 },
  sectionHeader: { backgroundColor: COLORS.background, paddingVertical: 8, color: COLORS.primaryText, fontSize: 17, fontWeight: "900" },
  timelineRow: { flexDirection: "row", minHeight: 116, paddingBottom: 10 },
  railColumn: { width: 30, alignItems: "center" },
  railDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.primary, marginTop: 8, zIndex: 2 },
  rail: { width: 2, flex: 1, backgroundColor: COLORS.timelineRail, marginTop: -1 },
  timelineCopy: { flex: 1, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, padding: 14, marginBottom: 7 },
  dateText: { color: COLORS.primary, fontSize: 10.5, fontWeight: "900", textTransform: "uppercase" },
  timelineTitle: { marginTop: 5, color: COLORS.primaryText, fontSize: 15, lineHeight: 21, fontWeight: "900" },
  mediaStack: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  mediaCircle: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", borderWidth: 2, borderColor: COLORS.white, backgroundColor: COLORS.surfaceSoft },
  mediaOverlap: { marginLeft: -20 },
  mediaMore: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: COLORS.white, backgroundColor: COLORS.surfaceFocus, alignItems: "center", justifyContent: "center" },
  mediaMoreText: { color: COLORS.primaryText, fontSize: 10, fontWeight: "900" },
  playBadge: { position: "absolute", right: 1, bottom: 1, width: 14, height: 14, borderRadius: 7, backgroundColor: "rgba(80,44,58,.75)", alignItems: "center", justifyContent: "center" },
  bookPage: { backgroundColor: COLORS.surface, borderRadius: 28, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 16 },
  bookImage: { width: "100%", aspectRatio: 1.55, borderRadius: 20, backgroundColor: COLORS.surfaceSoft },
  bookDate: { marginTop: 13, color: COLORS.primary, fontSize: 10, fontWeight: "900", textTransform: "uppercase" },
  bookTitle: { marginTop: 6, color: COLORS.primaryText, fontSize: 20, lineHeight: 27, fontWeight: "900" },
  bookMeta: { marginTop: 7, color: COLORS.secondaryText, fontSize: 11.5, fontWeight: "600" },
}));
