import { BLOOM_UI, WEB_SPACE, WEB_TYPE } from '../../../theme/bloomUiTokens';
import { BloomBottomSheet } from '../BloomBottomSheet';
import { createBloomStyles } from '../../../theme/createBloomStyles';
import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from 'react-native';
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

  
  return <BloomBottomSheet visible={visible} title="Chọn ảnh đại diện" onClose={onClose}>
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
  </BloomBottomSheet>;
}
const styles = createBloomStyles(() => StyleSheet.create({
  option:{minHeight:BLOOM_UI.button.large,flexDirection:"row",alignItems:"center",gap:BLOOM_UI.layout.rowGap,borderRadius:BLOOM_UI.card.radius,backgroundColor:COLORS.surface,paddingHorizontal:WEB_SPACE.sm,borderWidth:1,borderColor:COLORS.border},
  icon:{width:BLOOM_UI.icon.touch,height:BLOOM_UI.icon.touch,borderRadius:BLOOM_UI.button.radius,alignItems:"center",justifyContent:"center"},
  copy:{flex:1},optionTitle:{fontSize:14,fontWeight:"800",color:COLORS.primaryText},
  caption:{fontSize:WEB_TYPE.caption,color:COLORS.secondaryText,marginTop:4},
  removeAction:{flexDirection:"row",gap:8,alignItems:"center",justifyContent:"center",minHeight:BLOOM_UI.button.compact,marginTop:WEB_SPACE.xs},
  removeLabel:{fontSize:12,fontWeight:"800",color:COLORS.primary},
}));
