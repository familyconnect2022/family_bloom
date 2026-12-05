import {ActivityIndicator, View} from 'react-native';
import {useA3Theme} from '../../appearance3/useAppearance3';
import {useBloomMotionSetting} from '../../motion/BloomMotion';
import {BLOOM_UI, WEB_SPACE, WEB_TYPE} from '../../theme/bloomUiTokens';
import {BloomText} from './BloomText';

export function BloomLoading({ label, skeleton = false }: {label: string; skeleton?: boolean}) {
  const {colors} = useA3Theme();
  const motion = useBloomMotionSetting();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{busy:true}}
      style={{width:'100%',gap:WEB_SPACE.xs,padding:BLOOM_UI.layout.cardPadding,alignItems:'center'}}>
      {skeleton ? (
        <View accessible={false} style={{width:'100%',gap:WEB_SPACE.xs}}>
          {BLOOM_UI.skeleton.widths.map(width => (
            <View key={width} style={{width,height:WEB_SPACE.sm,borderRadius:BLOOM_UI.input.radius,
              backgroundColor:colors.softSurface}} />
          ))}
        </View>
      ) : motion.enabled ? <ActivityIndicator color={colors.primary} /> : null}
      <BloomText style={{fontSize:WEB_TYPE.secondary,color:colors.secondaryText}}>{label}</BloomText>
    </View>
  );
}
