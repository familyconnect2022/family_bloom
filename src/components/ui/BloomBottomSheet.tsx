import type {ReactNode} from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useA3Theme} from '../../appearance3/useAppearance3';
import {useBloomMotionSetting} from '../../motion/BloomMotion';
import {BLOOM_UI, WEB_SPACE, WEB_TYPE, WEB_WEIGHT} from '../../theme/bloomUiTokens';
import {BloomIconButton} from './BloomButtonComponents';
import {BloomText} from './BloomText';

export function BloomBottomSheet({visible,title,onClose,children}: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  const {colors}=useA3Theme();
  const {enabled}=useBloomMotionSetting();
  const insets=useSafeAreaInsets();
  return (
    <Modal transparent visible={visible} animationType={enabled?'slide':'none'} statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.backdrop,{backgroundColor:colors.overlay}]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng hộp lựa chọn"
          onPress={onClose} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.sheet,{
          backgroundColor:colors.card,paddingBottom:Math.max(insets.bottom,WEB_SPACE.md),
        }]}>
          <View style={styles.header}>
            <BloomText accessibilityRole="header" appearanceTone="primaryText" style={styles.title}>{title}</BloomText>
            <BloomIconButton icon="close" accessibilityRole="button" accessibilityLabel="Đóng" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
const styles=StyleSheet.create({
  backdrop:{flex:1,justifyContent:'flex-end'},
  sheet:{borderTopLeftRadius:BLOOM_UI.card.momentRadius,borderTopRightRadius:BLOOM_UI.card.momentRadius,
    maxHeight:BLOOM_UI.dialog.sheetMaxHeight,paddingTop:WEB_SPACE.sm,paddingHorizontal:BLOOM_UI.layout.screenPadding},
  header:{flexDirection:'row',alignItems:'center',gap:BLOOM_UI.layout.rowGap,marginBottom:WEB_SPACE.sm},
  title:{flex:1,fontSize:WEB_TYPE.pageTitle,fontWeight:WEB_WEIGHT.heavy},
  content:{gap:WEB_SPACE.xs},
});
