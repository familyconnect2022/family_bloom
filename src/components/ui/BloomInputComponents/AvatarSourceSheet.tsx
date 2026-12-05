import { BLOOM_UI, WEB_SPACE, WEB_TYPE, WEB_WEIGHT } from '../../../theme/bloomUiTokens';
import { useBloomMotionSetting } from '../../../motion/BloomMotion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBloomThemeRevision } from '../../../theme/BloomThemeProvider';
import { createBloomStyles } from '../../../theme/createBloomStyles';
import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { BloomText as Text } from '../BloomText';
import { COLORS } from "../../../constants/theme";
import { useA3Theme } from '../../../appearance3/useAppearance3';
import { useA3LegacyStyles } from '../../../appearance3/compatReactiveStyles';


export type AvatarPickerChoice = "camera" | "library";
export function AvatarSourceSheet({ visible, disabled, canRemove, onClose, onPick, onRemove }: {
  visible: boolean; disabled?: boolean; canRemove?: boolean; onClose: () => void;
  onPick: (choice: AvatarPickerChoice) => void;
  onRemove?: () => void;
}) {
  const __a3Colors = useA3Theme().colors;
  const __a3_styles = useA3LegacyStyles(styles);
  const motion = useBloomMotionSetting();
  const insets = useSafeAreaInsets();

  
  return <Modal transparent visible={visible} animationType={motion.enabled ? "slide" : "none"} statusBarTranslucent onRequestClose={onClose}>
    <View style={[__a3_styles.overlay, {backgroundColor:__a3Colors.overlay}]}>
      <Pressable accessibilityLabel="Đóng chọn ảnh" onPress={onClose} style={StyleSheet.absoluteFill}/>
      <View accessibilityViewIsModal style={[__a3_styles.sheet, {paddingBottom:Math.max(WEB_SPACE.md,insets.bottom)}]}>
        <View style={__a3_styles.handle}/>
        <View style={__a3_styles.header}>
          <Text style={__a3_styles.title}>Chọn ảnh đại diện</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={onClose} style={__a3_styles.close}>
            <Ionicons name="close" size={22} color={__a3Colors.primaryText}/>
          </Pressable>
        </View>
        <Pressable disabled={disabled} onPress={() => onPick("camera")} style={__a3_styles.option} accessibilityRole="button">
          <View style={[__a3_styles.icon,{ backgroundColor:__a3Colors.softSurface }]}><Ionicons name="camera-outline" size={23} color={__a3Colors.primary}/></View>
          <View style={__a3_styles.copy}><Text style={__a3_styles.optionTitle}>Chụp ảnh mới</Text><Text style={__a3_styles.caption}>Mở máy ảnh của điện thoại</Text></View>
          <Ionicons name="chevron-forward" size={17} color={__a3Colors.secondaryText}/>
        </Pressable>
        <Pressable disabled={disabled} onPress={() => onPick("library")} style={__a3_styles.option} accessibilityRole="button">
          <View style={[__a3_styles.icon,{ backgroundColor:__a3Colors.surface }]}><Ionicons name="images-outline" size={23} color={__a3Colors.primary}/></View>
          <View style={__a3_styles.copy}><Text style={__a3_styles.optionTitle}>Chọn từ thư viện ảnh</Text><Text style={__a3_styles.caption}>Ảnh đã lưu trên thiết bị</Text></View>
          <Ionicons name="chevron-forward" size={17} color={__a3Colors.secondaryText}/>
        </Pressable>
        {canRemove && onRemove ? <Pressable accessibilityRole="button" accessibilityLabel="Bỏ ảnh đại diện"
          onPress={onRemove} style={__a3_styles.removeAction}>
          <Ionicons name="trash-outline" size={16} color={__a3Colors.primary}/>
          <Text style={__a3_styles.removeLabel}>Bỏ ảnh đại diện</Text>
        </Pressable> : null}
      </View>
    </View>
  </Modal>;
}
const styles = createBloomStyles(() => StyleSheet.create({
  overlay: {flex:1,justifyContent:"flex-end"},
  sheet: {backgroundColor:COLORS.surface,borderTopLeftRadius:BLOOM_UI.card.momentRadius,borderTopRightRadius:BLOOM_UI.card.momentRadius,paddingTop:WEB_SPACE.sm,paddingHorizontal:BLOOM_UI.layout.screenPadding,maxHeight:BLOOM_UI.dialog.sheetMaxHeight},
  handle:{alignSelf:"center",width:42,height:5,borderRadius:BLOOM_UI.card.radius,backgroundColor:COLORS.softSurface,marginBottom:WEB_SPACE.sm},
  header:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:WEB_SPACE.sm},
  title:{fontSize:WEB_TYPE.pageTitle,fontWeight:WEB_WEIGHT.heavy,color:COLORS.primaryText},
  close:{width:BLOOM_UI.icon.touch,height:BLOOM_UI.icon.touch,borderRadius:BLOOM_UI.button.radius,backgroundColor:COLORS.surface,alignItems:"center",justifyContent:"center"},
  option:{minHeight:BLOOM_UI.button.large,flexDirection:"row",alignItems:"center",gap:BLOOM_UI.layout.rowGap,borderRadius:BLOOM_UI.card.radius,backgroundColor:COLORS.surface,marginBottom:WEB_SPACE.xs,paddingHorizontal:WEB_SPACE.sm,borderWidth:1,borderColor:COLORS.border},
  icon:{width:BLOOM_UI.icon.touch,height:BLOOM_UI.icon.touch,borderRadius:BLOOM_UI.button.radius,alignItems:"center",justifyContent:"center"},
  copy:{flex:1},optionTitle:{fontSize:14,fontWeight:"800",color:COLORS.primaryText},
  caption:{fontSize:WEB_TYPE.caption,color:COLORS.secondaryText,marginTop:4},
  removeAction:{flexDirection:"row",gap:8,alignItems:"center",justifyContent:"center",minHeight:BLOOM_UI.button.compact,marginTop:WEB_SPACE.xs},
  removeLabel:{fontSize:12,fontWeight:"800",color:COLORS.primary},
}));
