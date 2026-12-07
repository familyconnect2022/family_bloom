import { BLOOM_UI } from '../../../theme/bloomUiTokens';
import { useA3Theme } from '../../../appearance3/useAppearance3';
import { createBloomStyles } from '../../../theme/createBloomStyles';
import React from "react";
import { Animated, Pressable, PressableProps, StyleProp, StyleSheet, TextStyle, View, ViewStyle,  } from 'react-native';
import { BloomText as Text } from '../BloomText';
import { BloomIconProp, COLORS, renderIcon, useBloomTouchAnimation } from "./shared";
import { useA3LegacyStyles } from '../../../appearance3/compatReactiveStyles';


export interface BloomIconButtonProps extends Omit<PressableProps, "disabled"> {
  icon: BloomIconProp;
  size?: number;
  badgeCount?: number;
  color?: string;
  onPress: () => void;
  customStyle?: StyleProp<ViewStyle>;
  iconStyle?: StyleProp<ViewStyle | TextStyle>;
  badgeContainerStyle?: StyleProp<ViewStyle>;
  badgeTextStyle?: StyleProp<TextStyle>;
  disabled?: boolean | null;
}

export const BloomIconButton: React.FC<BloomIconButtonProps> = ({
  icon,
  size = 22,
  badgeCount,
  color,
  onPress,
  customStyle,
  iconStyle,
  badgeContainerStyle,
  badgeTextStyle,
  disabled,
  ...rest
}) => {
  const __a3_styles = useA3LegacyStyles(styles);
  const { colors } = useA3Theme();

  
  const { scaleAnim, handlePressIn, handlePressOut } = useBloomTouchAnimation(disabled);
  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={!!disabled}
        style={[__a3_styles.iconButton, !!disabled && __a3_styles.disabledButton, customStyle]}
        {...rest}
      >
        {renderIcon(icon, size, color ?? colors.primaryText, iconStyle)}
        {badgeCount !== undefined && badgeCount > 0 && (
          <View style={[__a3_styles.badgeContainer, badgeContainerStyle]}>
            <Text style={[__a3_styles.badgeText, badgeTextStyle]}>
              {badgeCount > 99 ? "99+" : badgeCount}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
};

const styles = createBloomStyles(() => StyleSheet.create({
  iconButton: {
    width: BLOOM_UI.icon.touch,
    height: BLOOM_UI.icon.touch,
    borderRadius: BLOOM_UI.button.radius,
    backgroundColor: COLORS.softSurface,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  badgeContainer: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: COLORS.destructive,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  badgeText: { color: COLORS.white, fontSize: 10, fontWeight: "800" },
  disabledButton: {
    backgroundColor: COLORS.accentBg,
    borderColor: COLORS.border,
    shadowOpacity: 0,
    elevation: 0,
    borderWidth: 0,
  },
}));

export function BloomRefetchButton({
  onPress,
  busy = false,
  label = 'Tải lại',
}: {
  onPress: () => void;
  busy?: boolean;
  label?: string;
}) {
  return (
    <BloomIconButton
      icon="refresh-outline"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
    />
  );
}
