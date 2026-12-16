import {userFacingMessage} from '../../../services/error/userFacingMessage';
import { useBloomThemeRevision } from '../../../theme/BloomThemeProvider';
import { createBloomStyles } from '../../../theme/createBloomStyles';
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { BloomText as Text } from '../../../components/ui/BloomText';
import { useAuth } from "@/context/AuthContext";
import {useVerifiedFamilyQueryScope} from "../../../context/FamilyRealtimeContext";
import { homeKitchenService } from "@/services/home/homeKitchenService";
import {createOptimisticValue} from "../../../services/performance/optimisticValue.cjs";
import type { BloomRecipe, KitchenPreferenceTag } from "@/types/homeLiving";
import { BloomNoteCallout } from "@/components/ui/BloomNoteCallout";
import { BloomTextInput } from "@/components/ui/BloomInputComponents";
import { COLORS } from "@/constants/theme";
import { useA3Theme } from '../../../appearance3/useAppearance3';
import { useA3LegacyStyles } from '../../../appearance3/compatReactiveStyles';


const PREFS: Array<{ key: KitchenPreferenceTag; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: "normal", label: "Ăn bình thường", icon: "restaurant-outline" },
  { key: "vegetarian", label: "Ăn chay", icon: "leaf-outline" },
  { key: "lowerSugar", label: "Ưu tiên ít đường", icon: "water-outline" },
  { key: "controlledCarb", label: "Kiểm soát tinh bột", icon: "options-outline" },
  { key: "lowerSodium", label: "Ưu tiên ít muối", icon: "heart-outline" },
];

const mealLabel: Record<string, string> = { sang: "Bữa sáng", trua: "Bữa trưa", toi: "Bữa tối" };

function RecipeCard({ recipe, title, onSwap, onOpen }: { recipe: BloomRecipe; title?: string; onSwap?: () => void; onOpen: () => void }) {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  return (
    <View style={__a3_styles.recipeCard}>
      {!!title && <Text style={__a3_styles.slotLabel}>{title}</Text>}
      <View style={__a3_styles.recipeTop}>
        <View style={__a3_styles.foodIcon}><Ionicons name="restaurant-outline" size={20} color={__a3Colors.primary} /></View>
        <View style={__a3_styles.recipeCopy}>
          <Text style={__a3_styles.recipeName}>{recipe.nameVi}</Text>
          <Text style={__a3_styles.recipeMeta}>{recipe.category} · {recipe.prepMinutes + recipe.cookMinutes} phút · {recipe.difficulty}</Text>
        </View>
      </View>
      <Text style={__a3_styles.recipeSummary}>{recipe.summary}</Text>
      <View style={__a3_styles.cardActions}>
        <Pressable onPress={onOpen} style={__a3_styles.secondaryButton}><Text style={__a3_styles.secondaryText}>Xem công thức</Text></Pressable>
        {!!onSwap && <Pressable onPress={onSwap} style={__a3_styles.secondaryButton}><Ionicons name="refresh-outline" size={15} color={__a3Colors.primary} /><Text style={__a3_styles.secondaryText}>Đổi món</Text></Pressable>}
      </View>
    </View>
  );
}

function RecipeDetail({ recipe, onClose }: { recipe: BloomRecipe; onClose: () => void }) {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  return (
    <View style={__a3_styles.detail}>
      <View style={__a3_styles.detailHeader}>
        <View style={{ flex: 1 }}><Text style={__a3_styles.detailTitle}>{recipe.nameVi}</Text><Text style={__a3_styles.recipeMeta}>{recipe.servings} khẩu phần · {recipe.prepMinutes + recipe.cookMinutes} phút</Text></View>
        <Pressable onPress={onClose} hitSlop={8}><Ionicons name="close-circle" size={28} color={__a3Colors.primary} /></Pressable>
      </View>
      <Text style={__a3_styles.sectionTitle}>Nguyên liệu</Text>
      {recipe.ingredients.map((item, i) => <Text key={`${item.name}-${i}`} style={__a3_styles.line}>• {item.name}: {item.amount}</Text>)}
      <Text style={__a3_styles.sectionTitle}>Cách làm</Text>
      {recipe.steps.map((step, i) => <View key={i} style={__a3_styles.step}><View style={__a3_styles.stepNo}><Text style={__a3_styles.stepNoText}>{i + 1}</Text></View><Text style={__a3_styles.stepText}>{step}</Text></View>)}
      <View style={__a3_styles.healthNote}><Ionicons name="information-circle-outline" size={18} color={__a3Colors.primary} /><Text style={__a3_styles.healthText}>{recipe.nutritionNote}</Text></View>
    </View>
  );
}

const tagsEq=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every(tag=>b.includes(tag));
export function KitchenFeaturePanel() {
 const {activeFamilyId}=useAuth();
 const scope=useVerifiedFamilyQueryScope(activeFamilyId);
 return scope?<ScopedKitchenFeaturePanel key={scope}/>:null;
}
function ScopedKitchenFeaturePanel() {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);

  
  const { user, activeFamilyId, profileStatus, membershipStatus, singleSessionStatus } = useAuth();
  const uid = user?.uid ?? "";
  const allowed=profileStatus==="ready"&&membershipStatus==="ready"&&(singleSessionStatus==="active"||singleSessionStatus==="off");
  const [controller]=useState(()=>createOptimisticValue<KitchenPreferenceTag[]>(["normal"],tagsEq));
  const [preference,setPreference]=useState(()=>controller.snapshot());
  const myTags=preference.value,saving=!!preference.pending;
  const [offsets, setOffsets] = useState({ sang: 0, trua: 0, toi: 0 });
  const [opened, setOpened] = useState<BloomRecipe | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    controller.reset();setPreference(controller.snapshot());setOffsets({sang:0,trua:0,toi:0});setOpened(null);setSearch("");setError(null);
    if (!activeFamilyId || !uid || !allowed) return;
    let live=true;
    const unsub = homeKitchenService.watchMyPreferences(
      activeFamilyId,
      uid,
      mine => {if(!live)return;controller.receive(mine?.tags?.length ? mine.tags : ["normal"]);setPreference(controller.snapshot());},
      e => {if(!live)return;controller.reset();setPreference(controller.snapshot());setError(userFacingMessage(e,"Bloom chưa nhớ được lựa chọn ăn uống của bạn. Thử lại một chút nhé."));},
      {confirmedOnly:true},
    );
    return ()=>{live=false;controller.reset();unsub();};
  }, [activeFamilyId, uid, allowed, controller]);

  const menu = useMemo(() => activeFamilyId && uid
    ? homeKitchenService.dailyMenu(activeFamilyId, uid, new Date(), myTags, offsets)
    : { sang: null, trua: null, toi: null, personalized: false, dayKey: "" }, [activeFamilyId, uid, myTags, offsets]);
  const searchResults = useMemo(() => search.trim() ? homeKitchenService.search(search, 20) : [], [search]);

  const togglePref = (tag: KitchenPreferenceTag) => {
    if(!allowed)return;
    const current=controller.snapshot().value,base=current.filter(x=>x!=="normal");
    const next:KitchenPreferenceTag[]=tag==="normal"?["normal"]:base.includes(tag)?base.filter(x=>x!==tag):[...base,tag];
    if(controller.edit(next.length?next:["normal"])){setPreference(controller.snapshot());setOffsets({sang:0,trua:0,toi:0});setError(null);}
  };

  const save = async () => {
    if (!activeFamilyId || !uid || !allowed) return;
    const operation=controller.begin();if(!operation)return;
    setPreference(controller.snapshot());setError(null);
    try {
      await homeKitchenService.saveMyPreferences(activeFamilyId,uid,operation.value);
      if(controller.ack(operation))setPreference(controller.snapshot());
    } catch(e) {
      if(controller.fail(operation)){setPreference(controller.snapshot());setOffsets({sang:0,trua:0,toi:0});setError(userFacingMessage(e,"Chưa xác nhận được lựa chọn. Đã khôi phục khẩu vị đã xác nhận gần nhất."));}
    }
  };

  if (opened) return <RecipeDetail recipe={opened} onClose={() => setOpened(null)} />;

  return (
    <View style={__a3_styles.wrapper}>
      <BloomTextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Tìm món mình đang thèm…"
        isSearch
        containerStyle={__a3_styles.searchField}
      />
      {!!search && (
        <View style={__a3_styles.menuList}>
          {searchResults.map(recipe => <RecipeCard key={recipe.id} recipe={recipe} onOpen={() => setOpened(recipe)} />)}
          {!searchResults.length && <Text style={__a3_styles.empty}>Chưa thấy món nào đúng ý. Thử một từ khóa khác nhé.</Text>}
        </View>
      )}

      <View style={__a3_styles.prefCard}>
        <Text style={__a3_styles.heading}>Khẩu vị & ưu tiên của tôi</Text>
        <BloomNoteCallout title="Chỉ cá nhân hoá khi bạn chọn" icon="options-outline" tone="green">Nếu để “Ăn bình thường”, bạn sẽ thấy đúng thực đơn chung của cả nhà hôm nay. Chỉ các bộ lọc bạn chủ động chọn mới làm thực đơn của riêng bạn khác đi.</BloomNoteCallout>
        <View style={__a3_styles.prefWrap}>
          {PREFS.map(pref => {
            const selected = myTags.includes(pref.key);
            return (
              <Pressable key={pref.key} disabled={saving||!allowed||!preference.ready} onPress={() => togglePref(pref.key)} style={[__a3_styles.prefChip, selected && __a3_styles.prefChipActive]}>
                <Ionicons name={pref.icon} size={15} color={selected ? __a3Colors.primaryText : __a3Colors.secondaryText} />
                <Text style={[__a3_styles.prefText, selected && __a3_styles.prefTextActive]}>{pref.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable disabled={saving||!allowed||!preference.ready||tagsEq(myTags,preference.base)} onPress={() => void save()} style={[__a3_styles.saveButton, saving && { opacity: 0.55 }]}><Text style={__a3_styles.saveText}>{saving ? "Đang đồng bộ…" : "Lưu lựa chọn"}</Text></Pressable>
      </View>

      {!!error && <Text style={__a3_styles.error}>{error}</Text>}

      <View style={__a3_styles.titleRow}>
        <View><Text style={__a3_styles.heading}>Gợi ý hôm nay</Text><Text style={__a3_styles.help}>{menu.personalized ? "Đang dùng bộ lọc riêng của bạn. Bạn có thể đổi món trong chế độ này; xóa bộ lọc để quay về thực đơn chung của cả nhà." : "Thực đơn chung của cả nhà — đổi theo ngày và giống nhau với mọi thành viên chưa bật bộ lọc."}</Text></View>
      </View>
      <View style={__a3_styles.menuList}>
        {(["sang", "trua", "toi"] as const).map(slot => {
          const recipe = menu[slot];
          return recipe ? <RecipeCard
            key={slot}
            title={mealLabel[slot]}
            recipe={recipe}
            onOpen={() => setOpened(recipe)}
            onSwap={menu.personalized ? () => setOffsets(o => ({ ...o, [slot]: o[slot] + 1 })) : undefined}
          /> : null;
        })}
      </View>

      <BloomNoteCallout title="Một thực đơn mới mỗi ngày" icon="sunny-outline" tone="amber">Mỗi ngày Bloom mở ra một thực đơn chung mới cho cả nhà. Khi bạn chọn khẩu vị riêng, những gợi ý dành cho bạn sẽ đổi theo thật nhẹ nhàng.</BloomNoteCallout>
    </View>
  );
}

const styles = createBloomStyles(() => StyleSheet.create({
  wrapper: { marginTop: 18, gap: 14, paddingBottom: 24 },
  prefCard: { borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, padding: 15, gap: 10 },
  heading: { color: COLORS.primaryText, fontSize: 16, fontWeight: "900" },
  help: { color: COLORS.secondaryText, fontSize: 11.5, lineHeight: 16, marginTop: 3 },
  prefWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  prefChip: { flexDirection: "row", gap: 5, alignItems: "center", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 999, backgroundColor: COLORS.softSurface },
  prefChipActive: { backgroundColor: COLORS.accentBg, borderWidth: 1, borderColor: COLORS.primary },
  prefText: { color: COLORS.secondaryText, fontSize: 10.5, fontWeight: "800" },
  prefTextActive: { color: COLORS.primaryText },
  saveButton: { alignSelf: "flex-start", backgroundColor: COLORS.primary, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  saveText: { color: COLORS.white, fontSize: 11.5, fontWeight: "900" },
  titleRow: { marginTop: 2 },
  menuList: { gap: 10 },
  recipeCard: { borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, padding: 15 },
  slotLabel: { color: COLORS.primary, fontSize: 10.5, fontWeight: "900", textTransform: "uppercase", marginBottom: 9 },
  recipeTop: { flexDirection: "row", gap: 10, alignItems: "center" },
  foodIcon: { width: 42, height: 42, borderRadius: 15, backgroundColor: COLORS.softSurface, alignItems: "center", justifyContent: "center" },
  recipeCopy: { flex: 1 },
  recipeName: { color: COLORS.primaryText, fontSize: 14.5, fontWeight: "900" },
  recipeMeta: { marginTop: 3, color: COLORS.secondaryText, fontSize: 10.5 },
  recipeSummary: { marginTop: 9, color: COLORS.secondaryText, fontSize: 12, lineHeight: 17 },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 11 },
  secondaryButton: { flexDirection: "row", gap: 4, alignItems: "center", backgroundColor: COLORS.softSurface, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8 },
  secondaryText: { color: COLORS.primary, fontSize: 10.5, fontWeight: "900" },
  searchField: { marginBottom: 12 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 15, paddingHorizontal: 12, minHeight: 46 },
  searchInput: { flex: 1, color: COLORS.primaryText, fontSize: 13 },
  catalogNote: { flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: COLORS.softSurface, borderRadius: 16, padding: 12 },
  catalogNumber: { color: COLORS.primary, fontSize: 22, fontWeight: "900" },
  catalogText: { flex: 1, color: COLORS.secondaryText, fontSize: 11, lineHeight: 15 },
  detail: { marginTop: 18, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 22, padding: 16, gap: 8, marginBottom: 24 },
  detailHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  detailTitle: { color: COLORS.primaryText, fontSize: 20, lineHeight: 25, fontWeight: "900" },
  sectionTitle: { marginTop: 10, color: COLORS.primaryText, fontSize: 14, fontWeight: "900" },
  line: { color: COLORS.secondaryText, fontSize: 12.5, lineHeight: 19 },
  step: { flexDirection: "row", gap: 9, alignItems: "flex-start", marginTop: 5 },
  stepNo: { width: 25, height: 25, borderRadius: 9, backgroundColor: COLORS.accentBg, alignItems: "center", justifyContent: "center" },
  stepNoText: { color: COLORS.primaryText, fontSize: 11, fontWeight: "900" },
  stepText: { flex: 1, color: COLORS.secondaryText, fontSize: 12.5, lineHeight: 19 },
  healthNote: { flexDirection: "row", gap: 7, alignItems: "flex-start", backgroundColor: COLORS.softSurface, borderRadius: 13, padding: 10, marginTop: 9 },
  healthText: { flex: 1, color: COLORS.secondaryText, fontSize: 10.5, lineHeight: 15 },
  error: { color: COLORS.primary, backgroundColor: COLORS.surface, padding: 10, borderRadius: 12, fontSize: 12 },
  empty: { textAlign: "center", color: COLORS.secondaryText, paddingVertical: 18, fontSize: 12 },
}));
